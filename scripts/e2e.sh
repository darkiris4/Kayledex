#!/usr/bin/env bash
# Browser end-to-end tests of a built image with PostgreSQL, at desktop and phone widths.
# Each width gets a fresh installation on a private network, and the browser runs in the
# Playwright container on the same network, so only Docker is needed and no port is
# published. Without an image, one is built from this checkout and removed afterwards.
# Traces and screenshots of failed tests are left in e2e/test-results/. Removes
# everything it started.
#
#   scripts/e2e.sh [IMAGE]
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
image="${1:-}"

suffix="$$"
network="kayledex-e2e-$suffix"
db="kayledex-e2e-db-$suffix"
app="kayledex-e2e-app-$suffix"
browser="kayledex-e2e-runner-$suffix"
built=""

# The browser image must carry the same Playwright version as e2e/package.json.
playwright="$(sed -n 's/.*"@playwright\/test": "\(.*\)".*/\1/p' "$root/e2e/package.json")"
runner="mcr.microsoft.com/playwright:v$playwright-noble"

stop() {
  docker rm -f "$browser" "$app" "$db" > /dev/null 2>&1 || true
  docker network rm "$network" > /dev/null 2>&1 || true
}

cleanup() {
  stop
  if [[ -n "$built" ]]; then
    docker rmi "$built" > /dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

if [[ -z "$image" ]]; then
  image="kayledex:e2e-$suffix"
  docker build -f "$root/docker/Dockerfile" -t "$image" "$root"
  built="$image"
fi

results="$root/e2e/test-results"
rm -rf "$results"
mkdir -p "$results"

start() {
  docker network create "$network" > /dev/null
  docker run -d --name "$db" --network "$network" \
    -e POSTGRES_USER=kayledex -e POSTGRES_PASSWORD=e2e -e POSTGRES_DB=kayledex \
    postgres:16 > /dev/null

  for _ in $(seq 1 60); do
    docker exec "$db" pg_isready -h 127.0.0.1 -U kayledex -d kayledex > /dev/null 2>&1 && break
    sleep 1
  done

  # The browser reaches the app as "kayledex"; "app" is a top-level domain that browsers
  # only open over HTTPS.
  docker run -d --name "$app" --network "$network" --network-alias kayledex \
    -e DATABASE_URL="postgresql+psycopg://kayledex:e2e@$db:5432/kayledex" \
    -e ATTACHMENTS_DIR=/data/attachments -e TZ=UTC \
    -e ALLOW_FACTORY_RESET=true --tmpfs /data/backups "$image" > /dev/null

  for _ in $(seq 1 90); do
    docker exec "$app" python -c \
      "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/api/health')" \
      > /dev/null 2>&1 && return
    sleep 1
  done
  echo "FAIL the app did not become healthy" >&2
  docker logs "$app" 2>&1 | tail -30 >&2
  exit 1
}

status=0
for project in desktop phone; do
  echo "== $project"
  start
  if ! docker run --rm --name "$browser" --network "$network" --ipc=host \
    --user "$(id -u):$(id -g)" -e HOME=/tmp -e TZ=UTC -e CI=1 \
    -e BASE_URL=http://kayledex:8080 -e PROJECT="$project" \
    -v "$root/e2e:/e2e:ro" -v "$results:/results" "$runner" bash -c '
      set -e
      mkdir /tmp/work
      cp -r /e2e/package.json /e2e/package-lock.json /e2e/playwright.config.ts /e2e/tests /tmp/work/
      cd /tmp/work
      npm ci --no-audit --no-fund --silent
      npx playwright test --project="$PROJECT" --output="/results/$PROJECT"
    '; then
    status=1
    echo "-- app log" >&2
    docker logs "$app" 2>&1 | tail -30 >&2
  fi
  stop
done

exit "$status"
