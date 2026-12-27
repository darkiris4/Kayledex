#!/usr/bin/env bash
# Lists attachment, photo, logo and archived report rows whose file is missing, and
# files in the attachments directory that no row points at. It changes nothing. Run it on the server
# while the app is up.
set -euo pipefail

cd "$(dirname "$0")/.."

docker compose exec -T app python -m app.core.orphans
