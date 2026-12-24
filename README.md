# Kayledex

<p align="center">
  <img src="docs/branding/kayledex.jpeg" alt="Kayledex" width="720">
</p>

Self-hosted, open-source homeschool recordkeeping and academic management platform. Kayledex is built around one idea: **recording a normal homeschool day should take seconds**, while the reports it produces should look professional enough to hand to a state office, umbrella school, or co-op. Full product spec: [`docs/Homeschool Recordkeeping Platform — Product Specification.md`](docs/Homeschool%20Recordkeeping%20Platform%20—%20Product%20Specification.md).

## Features

- **Quick daily logging** — record a subject, activity, and duration in seconds, with or without an attached curriculum; past days remain fully editable
- **Multiple students, school years, and subjects** — flexible enough for mixed curricula, self-created lessons, field trips, and informal instruction
- **A curriculum library and per-student enrollments** — reuse a curriculum across siblings, work at each student's own pace across school years, and track lesson progress; curriculum is entirely optional per activity
- **Grades and assignments**, with a configurable grading scale and weighted categories
- **Completion review and course records** — finishing a curriculum, early or in full, offers to mark it complete, record the course it fulfils, keep a note and start the next one; nothing is recorded without being asked for
- **Attendance tracking** by instructional days and/or hours — configurable per school year, not hard-coded to any one state's rules
- **State compliance profiles** (Illinois shipped; more contributable under `compliance/US/<state>/`, each sourced and versioned) — a State Requirements page shows what's satisfied and what isn't
- **File attachments** on activities and assignments (photos of worksheets, scanned assignments, PDFs)
- **PDF and CSV reports** — attendance, subject activity, academic report card, curriculum progress, daily activity log — each PDF branded with your own logo or the Kayledex mark by default (configurable in Settings)
- **Calendar** view of the school year, with per-day status (instructional, holiday, sick, field trip, etc.)
- **Light/dark theme** with a few accent-color and background presets
- **Data export and backup** — a one-click full backup (ZIP: every record plus attachments, student photos and the report logo) or JSON/CSV data-only exports from Settings, plus a `pg_dump`-based whole-server backup/restore script pair for disaster recovery (see [Backup & Restore](#backup--restore) below)
- Runs entirely offline: no cloud account, no external APIs, no telemetry — your data stays in your own PostgreSQL database

## Status

Early development, but the core loop works end-to-end for a single family: log a day, track curriculum and grades, check compliance, generate a report, back it up. Not yet built: global search, re-importing a JSON/CSV export back into the app, transcripts, portfolio reports, and multi-family/authenticated deployments — see the spec's MVP and Post-MVP sections (§42–43) for the full roadmap.

## Running it

Each release is tested, scanned, and published as a container image to
`ghcr.io/darkiris4/kayledex`, tagged with its version (for example `0.1.1`). `docker-compose.yml`
pulls the version named by `KAYLEDEX_VERSION` in `.env`:

```bash
cp .env.example .env
docker compose up -d
```

App will be available at `http://localhost:8080` (health check: `/api/health`; the running version: `/api/version`, also shown at the bottom of Settings).

## Backup & Restore

**From the app (Settings → Backup and export)**: a per-family "Full Backup" ZIP (structured data plus attachments, student photos and the report logo), or data-only JSON/CSV if you don't need the files.

**Whole-server backup** (every family, via `pg_dump` — recommended for actual disaster recovery):

```bash
scripts/backup.sh                    # writes ./backups/homeschool-backup-<timestamp>.tar.gz
scripts/restore.sh ./backups/homeschool-backup-<timestamp>.tar.gz
```

`restore.sh` is destructive — it stops the app, drops and recreates the database, and replaces the `attachments/` directory, before restoring from the archive. It asks for confirmation first.

## Releases and upgrading

Versions follow [semantic versioning](https://semver.org/) and are 0.x while the app is in early development. Every release is listed in [`CHANGELOG.md`](CHANGELOG.md) and on the GitHub releases page, with its package list (an SBOM) attached.

To upgrade: read the changelog entry for the new version, take a backup (see above), set `KAYLEDEX_VERSION` in `.env` to the new version, and run `docker compose up -d`. Database migrations run when the app starts and only go forward, so go back to an older version only from a backup.

## End-to-end tests

`scripts/e2e.sh` builds the image from the checkout, starts it with PostgreSQL, and runs the
browser tests in `e2e/` at desktop and phone widths: first-run setup, logging an activity,
adding a curriculum and a scored assignment, the state requirements page, report downloads,
row menus, the Settings screens, managing and switching students, the calendar day details and touch
target sizes.
It needs only Docker. To test an image that is already built, name it:
`scripts/e2e.sh IMAGE`. Traces and screenshots of failed tests are left in `e2e/test-results/`.

## Layout

- `src/backend/` — FastAPI application
- `src/frontend/` — React/TypeScript frontend
- `compliance/US/<state>/` — sourced, versioned state compliance profiles
- `docs/branding/` — logo source art
- `attachments/` — bind-mounted upload storage (not committed)
- `docker/` — Dockerfile (multi-stage: Node builds the frontend, Python serves both the API and the built frontend as static files)
- `scripts/` — `backup.sh` / `restore.sh`, the end-to-end test runner (`e2e.sh`), and the scripts the release workflow runs (`release-notes.sh`, `check-pins.sh`, `smoke-test.sh`)
- `e2e/` — browser tests of the built image (Playwright)
- `CHANGELOG.md` — what changed in each release

## Contributing

Work happens on branches off `develop`, and pull requests are welcome against `develop`. `main` holds released code and is tagged for each release.

## License

[GNU AGPL-3.0](LICENSE). If you modify this and run it as a network service, you're required to make your modified source available to its users.
