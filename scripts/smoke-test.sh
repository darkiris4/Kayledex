#!/usr/bin/env bash
# Starts PostgreSQL and the given image on a private network, waits for the app, and checks
# that it is healthy, reports the expected version, has applied its migrations and seeded
# its reference data, and serves the frontend. Removes everything it started. The release
# workflow runs it against the candidate image before anything is pushed.
#
#   scripts/smoke-test.sh IMAGE VERSION
set -euo pipefail

image="${1:?usage: $0 IMAGE VERSION}"
version="${2:?usage: $0 IMAGE VERSION}"

suffix="$$"
network="kayledex-smoke-$suffix"
db="kayledex-smoke-db-$suffix"
app="kayledex-smoke-app-$suffix"

cleanup() {
  docker rm -f "$app" "$db" > /dev/null 2>&1 || true
  docker network rm "$network" > /dev/null 2>&1 || true
}
trap cleanup EXIT

fail() {
  echo "FAIL $1" >&2
  docker logs "$app" 2>&1 | tail -30 >&2 || true
  exit 1
}

docker network create "$network" > /dev/null
docker run -d --name "$db" --network "$network" \
  -e POSTGRES_USER=kayledex -e POSTGRES_PASSWORD=smoke -e POSTGRES_DB=kayledex \
  postgres:16 > /dev/null

for _ in $(seq 1 60); do
  docker exec "$db" pg_isready -h 127.0.0.1 -U kayledex -d kayledex > /dev/null 2>&1 && break
  sleep 1
done

docker run -d --name "$app" --network "$network" \
  -e DATABASE_URL="postgresql+psycopg://kayledex:smoke@$db:5432/kayledex" \
  -e ATTACHMENTS_DIR=/data/attachments -e TZ=UTC \
  -p 127.0.0.1::8080 "$image" > /dev/null

port="$(docker port "$app" 8080/tcp | head -1 | sed 's/.*://')"
base="http://127.0.0.1:$port"

for _ in $(seq 1 90); do
  curl -fsS "$base/api/health" > /dev/null 2>&1 && break
  sleep 1
done

check() {
  local name="$1" got="$2" want="$3"
  if [[ "$got" != "$want" ]]; then
    fail "$name: wanted $want, got $got"
  fi
  echo "ok   $name"
}

check "health" "$(curl -fsS "$base/api/health" || echo unreachable)" '{"status":"ok"}'
check "version" "$(curl -fsS "$base/api/version" || echo unreachable)" "{\"version\":\"$version\"}"
check "migrations applied" "$(curl -fsS -o /dev/null -w '%{http_code}' "$base/api/families" || echo unreachable)" "200"
profiles="$(curl -fsS "$base/api/compliance/profiles" || echo unreachable)"
if [[ "$profiles" == "[]" || "$profiles" == "unreachable" ]]; then
  fail "compliance profiles seeded: got $profiles"
fi
echo "ok   compliance profiles seeded"
check "frontend served" "$(curl -fsS "$base/" | head -c 15 | tr 'A-Z' 'a-z')" "<!doctype html>"
