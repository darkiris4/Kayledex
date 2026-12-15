#!/usr/bin/env bash
# Tests scripts/release-notes.sh against a changelog made for the purpose.
#
#   scripts/test-release-notes.sh
set -uo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cat > "$work/CHANGELOG.md" <<'LOG'
# Kayledex Changelog

## Unreleased

- Fix: not released yet.

## v2.0.0

- Feature: the second.

- Deploy: the app changes.

## v1.5.0

- Feature: the first.

## v1.4.0
LOG

failed=0
check() {
  local name="$1" want="$2" got
  shift 2
  got="$("$@" 2>&1)"
  if [[ "$got" != "$want" ]]; then
    echo "FAIL $name"
    echo "  wanted: $(printf '%q' "$want")"
    echo "  got:    $(printf '%q' "$got")"
    failed=1
  else
    echo "ok   $name"
  fi
}
notes() { "$root/scripts/release-notes.sh" "$1" "$work/CHANGELOG.md"; }

check "an entry, up to the next heading" $'- Feature: the second.\n\n- Deploy: the app changes.' notes v2.0.0
check "the tag may be written without the v" '- Feature: the first.' notes 1.5.0
check "a release with no entry is an error" 'CHANGELOG.md has no entry for v3.0.0' notes v3.0.0
check "an entry with nothing under it is an error" 'CHANGELOG.md has no entry for v1.4.0' notes v1.4.0
check "what is not released yet is not a release" 'CHANGELOG.md has no entry for vUnreleased' notes Unreleased

exit $failed
