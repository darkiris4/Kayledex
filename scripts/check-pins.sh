#!/usr/bin/env bash
# Checks that a release version matches every place the version is written: the backend
# and frontend packages, the frontend lock file, the default image version in
# docker-compose.yml and KAYLEDEX_VERSION in .env.example. The release workflow runs it
# against the tag, so a tag cannot ship with a version that disagrees with the files.
#
#   scripts/check-pins.sh VERSION
set -euo pipefail

version="${1:?usage: $0 VERSION}"
version="${version#v}"
root="$(cd "$(dirname "$0")/.." && pwd)"

pins=(
  "src/backend/pyproject.toml|$(sed -n 's/^version = "\(.*\)"$/\1/p' "$root/src/backend/pyproject.toml" | head -1)"
  "src/frontend/package.json|$(sed -n 's/^  "version": "\(.*\)",$/\1/p' "$root/src/frontend/package.json" | head -1)"
  "src/frontend/package-lock.json|$(sed -n 's/^  "version": "\(.*\)",$/\1/p' "$root/src/frontend/package-lock.json" | head -1)"
  "docker-compose.yml|$(sed -n 's/.*KAYLEDEX_VERSION:-\([^}]*\)}.*/\1/p' "$root/docker-compose.yml" | head -1)"
  ".env.example|$(sed -n 's/^KAYLEDEX_VERSION=\(.*\)$/\1/p' "$root/.env.example" | head -1)"
)

status=0
for pin in "${pins[@]}"; do
  file="${pin%%|*}"
  value="${pin#*|}"
  if [[ -z "$value" ]]; then
    echo "could not read the version from $file" >&2
    status=1
  elif [[ "$value" != "$version" ]]; then
    echo "$file is at '$value' but the release is '$version'" >&2
    status=1
  fi
done

if [[ $status -eq 0 ]]; then
  echo "All version pins are at $version."
fi
exit $status
