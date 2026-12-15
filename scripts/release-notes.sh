#!/usr/bin/env bash
# Prints the changelog entry of a release: the lines under its "## vX.Y.Z" heading in
# CHANGELOG.md, up to the next heading. The release workflow publishes it as the notes of
# the release, and checks before anything is built that there is one. A release with no
# entry, or an empty one, is an error.
#
#   scripts/release-notes.sh VERSION [CHANGELOG]
set -euo pipefail

version="${1:?usage: $0 VERSION [CHANGELOG]}"
version="${version#v}"
file="${2:-$(dirname "$0")/../CHANGELOG.md}"

notes="$(awk -v heading="## v$version" '$0 == heading { found = 1; next } found && /^## / { exit } found' "$file" | sed '/./,$!d')"

if [[ -z "${notes//[[:space:]]/}" ]]; then
  echo "CHANGELOG.md has no entry for v$version" >&2
  exit 1
fi

printf '%s\n' "$notes"
