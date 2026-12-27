# Kayledex

<p align="center">
  <img src="docs/branding/kayledex.jpeg" alt="Kayledex" width="720">
</p>

Self-hosted, open-source homeschool recordkeeping and academic management platform. Kayledex is built around one idea: **recording a normal homeschool day should take seconds**, while the reports it produces should look professional enough to hand to a state office, umbrella school, or co-op. Full product spec: [`docs/Homeschool Recordkeeping Platform — Product Specification.md`](docs/Homeschool%20Recordkeeping%20Platform%20—%20Product%20Specification.md).

## Features

- **Quick daily logging** — record a subject, activity, and duration in seconds, with or without an attached curriculum; past days remain fully editable
- **Daily routine** — a weekly schedule of subjects for each student, with optional start times and curricula: log an item with one tap, skip it for the day, or repeat the previous school day
- **Multiple students, school years, and subjects** — flexible enough for mixed curricula, self-created lessons, field trips, and informal instruction
- **A curriculum library** shared by the family — make a curriculum from a lesson count, or from a lesson list typed, pasted or imported from CSV, and track it by lessons, toward a goal of hours or with no fixed end; curriculum is optional for every activity
- **Per-student enrollments** — each student works from their own copy, at their own pace and across school years, with lesson statuses, bulk completing and excusing, and library edits applied only when asked
- **Learning by subject** — active curricula with progress, time and grade, each with a page for its assignments and lessons
- **Grades and assignments** — points-based grades for each curriculum, optionally weighted by assignment type, with configurable letter cutoffs and several scores entered at once; there is no subject or overall grade
- **Completion review and course records** — finishing a curriculum, early or in full, offers to mark it complete, record the course it fulfils, keep a note and start the next one; nothing is recorded without being asked for
- **Official course records**: finalising a record freezes its grade, hours and credit, keeps each earlier version and shows when the work has changed since; report cards can be archived as PDFs with their date and SHA-256 hash
- **Credit hours and reporting periods**: hours shown against a course's credit (120 to a credit unless changed), and optional named date ranges with a progress report of each
- **Transcript**: official course records by year with credit earned and GPA, a grading key, and optional course descriptions and signature line
- **Graduation plan**: an optional list of credits by subject for each student, filled by official course records
- **Pace**: about when a curriculum would be finished at the recent pace over school days, against an optional target date; it can be turned off
- **Reading log** for each student: title, author, dates and notes, under Records
- **Subject notes** with a date, an optional curriculum and attachments
- **Attendance tracking** by instructional days and/or hours — configurable per school year, not hard-coded to any one state's rules, with a family setting for whether a partial day counts as a full day, half a day or not at all
- **State compliance profiles** (Illinois shipped; more contributable under `compliance/US/<state>/`, each sourced and versioned) — a State Requirements page shows what's satisfied and what isn't
- **File attachments** on activities, assignments and subject notes (photos of worksheets, scanned assignments, PDFs)
- **PDF and CSV reports** — attendance, subject activity, academic report card, curriculum progress, daily activity log — each PDF branded with your own logo or the Kayledex mark by default (configurable in Settings)
- **Today** screen with the day's routine and its progress, what is waiting in each curriculum, the last few days and the catch-up tool
- **Search** across activities, notes, lessons, assignments, books and curricula, with student and date filters; `/` or Ctrl/⌘ K opens it
- **Calendar** view of the school year, with per-day status (instructional, holiday, sick, field trip, etc.)
- **Light/dark theme** with a few accent-color and background presets
- **Installable** on a phone or computer's home screen, once served over HTTPS (see [HTTPS and installing the app](#https-and-installing-the-app))
- **Optional sign-in**: one shared password for the whole app, off unless turned on (see [Sign-in](#sign-in))
- **Data export and backup** — a one-click full backup (ZIP: every record plus attachments, student photos, the report logo and archived reports) or JSON/CSV data-only exports from Settings, plus a `pg_dump`-based whole-server backup/restore script pair for disaster recovery (see [Backup & Restore](#backup--restore) below)
- Runs entirely offline: no cloud account, no external APIs, no telemetry — your data stays in your own PostgreSQL database

## Status

Early development, but the core loop works end-to-end for a single family: log a day, track curriculum and grades, check compliance, generate a report, back it up. Not yet built: importing CSV exports, portfolio reports, merging an import into existing records, and separate accounts or roles — see the spec's MVP and Post-MVP sections (§42–43) for the full roadmap.

## Running it

Each release is tested, scanned, and published as a container image to
`ghcr.io/darkiris4/kayledex`, tagged with its version (for example `0.1.1`). `docker-compose.yml`
pulls the version named by `KAYLEDEX_VERSION` in `.env`:

```bash
cp .env.example .env
docker compose up -d
```

App will be available at `http://localhost:8080` (health check: `/api/health`; the running version: `/api/version`, also shown at the bottom of Settings).

## Sign-in

As installed, Kayledex asks for no password: anyone who can reach it can read and change every record. Leave it that way only on a network where that is acceptable, and never expose it to the internet as it is. There are two ways to ask for a password, and they can be used together.

### A login at a reverse proxy

A proxy in front of the app can ask for a password before passing anything on. Protect the whole site, not only the pages: the API under `/api` holds the same records. Then stop the app being reached around the proxy, by publishing its port on the server itself only, with `APP_PORT=127.0.0.1:8080` in `.env` when the proxy runs on the same machine.

Caddy, with the password hash made by `caddy hash-password`:

```
kayledex.home.arpa {
    basic_auth {
        family <hash>
    }
    reverse_proxy 127.0.0.1:8080
}
```

nginx, with the password file made by `htpasswd -c /etc/nginx/kayledex.htpasswd family`:

```nginx
server {
    listen 443 ssl;
    server_name kayledex.home.arpa;
    ssl_certificate     /etc/nginx/kayledex.crt;
    ssl_certificate_key /etc/nginx/kayledex.key;
    # Larger than the biggest photo or export uploaded.
    client_max_body_size 200m;

    auth_basic           "Kayledex";
    auth_basic_user_file /etc/nginx/kayledex.htpasswd;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### The shared password

**Settings → Sign-in** sets one password for the whole app. From then on every API route and every download asks for a signed-in browser; only the health check, the sign-in form and its status stay open. A browser stays signed in for 30 days. After five wrong passwords from one address, more are refused for 15 minutes (behind a proxy all browsers share the proxy's address). Restarting the app clears that count. There are no separate accounts or roles.

Send the password over HTTPS, or anyone on the network can read it as it passes.

**A lost password** is reset from the server:

```bash
docker compose exec app python -m app.password off   # turns sign-in off
docker compose exec app python -m app.password set   # or asks for a new password
```

The password is kept as an scrypt hash. It is part of a whole-server backup, so restoring one brings back the password of that time, and it is not part of a family's export. **Delete everything** leaves it in place.

**Dashboard tiles** cannot sign in. Settings → Sign-in makes a read-only token that reads `GET /api/dashboard/learning` and nothing else; the tile sends it as `Authorization: Bearer <token>`. The token is shown once, can be replaced or removed there, and goes when sign-in is turned off. A proxy login also uses the `Authorization` header, so a tile behind one needs to reach the app without it.

## HTTPS and installing the app

The app itself serves plain HTTP. Put HTTPS in front of it to protect what is sent, to use the camera document scanner (browsers only open the camera to secure pages) and to install the app. Any of these works:

**Caddy with its own certificate authority**, for a name that only the home network knows:

```
kayledex.home.arpa {
    tls internal
    reverse_proxy 127.0.0.1:8080
}
```

Point the name at the server in the router's DNS. Then install Caddy's root certificate (`pki/authorities/local/root.crt` in Caddy's data directory) on each device and trust it; on iOS that also needs turning on under Settings → General → About → Certificate Trust Settings.

**Caddy with a public certificate**, for a domain you own: replace `tls internal` with the [DNS challenge](https://caddyserver.com/docs/automatic-https#dns-challenge) of your DNS provider, which needs no port open to the internet. Devices trust the certificate without any setup.

**Tailscale**, if the devices are on a tailnet with HTTPS certificates enabled: `tailscale serve --bg 8080` serves the app at `https://<machine>.<tailnet>.ts.net`.

An nginx example is under [Sign-in](#a-login-at-a-reverse-proxy); leave out the two `auth_basic` lines for HTTPS alone. A proxy should send `X-Forwarded-Proto` (Caddy and Tailscale do), so that the sign-in cookies are marked secure.

**Installing**, from the HTTPS address:

- Android (Chrome): menu → **Add to Home screen** → **Install**.
- iPhone and iPad (Safari): Share → **Add to Home Screen**.
- Desktop (Chrome or Edge): the install icon in the address bar.

The installed app keeps its own pages so that it opens quickly, but keeps no records and needs the server for everything: away from the home network (or the tailnet) it opens and says that it cannot load. Nothing can be logged offline.

## Backup & Restore

**From the app (Settings → Backup and export)**: a per-family "Full Backup" ZIP (structured data plus attachments, student photos, the report logo and archived reports), or data-only JSON/CSV if you don't need the files.

**Importing a family's export** (Settings → Backup and export, or the first screen of a new installation) adds the family of a full backup ZIP, or of a JSON export without its files, to an installation. It is always added as a new family, with new ids: nothing already there is changed or merged. The file is checked and described before anything is stored, and a damaged or altered one adds nothing. State requirements are matched by profile version and wording, and any the installation lacks are named. Sign-in settings are not part of an export. Exports from 0.1 cannot be imported. The largest file is 512 MB (`IMPORT_MAX_MB` in `.env`); a reverse proxy may have a limit of its own.

**Whole-server backup** (every family, via `pg_dump` — recommended for actual disaster recovery):

```bash
scripts/backup.sh                    # writes ./backups/homeschool-backup-<timestamp>.tar.gz
scripts/restore.sh ./backups/homeschool-backup-<timestamp>.tar.gz
```

**Delete everything** (Settings → Delete everything) erases every family in the installation and is turned off by default. To allow it, set `ALLOW_FACTORY_RESET=true` in `.env` and run `docker compose up -d`. Before erasing, the app writes `./backups/kayledex-before-reset-<timestamp>.tar.gz`, which `restore.sh` reads like any other backup; if the backup cannot be written, nothing is erased. The archive holds every record, so only the owner of the `./backups` folder can read it; if Docker created that folder, the owner is root and `restore.sh` needs `sudo`. An installation with an older `docker-compose.yml` needs the current one, which passes the variable to the app and mounts `./backups`. Set the variable back to `false` afterwards.

`restore.sh` is destructive — it stops the app, drops and recreates the database, and replaces the `attachments/` directory, before restoring from the archive. It asks for confirmation first.

`scripts/attachment-report.sh` lists records whose stored file is missing and files that no record points at. It changes nothing.

## Releases and upgrading

Versions follow [semantic versioning](https://semver.org/) and are 0.x while the app is in early development. Every release is listed in [`CHANGELOG.md`](CHANGELOG.md) and on the GitHub releases page, with its package list (an SBOM) attached.

To upgrade: read the changelog entry for the new version, take a backup (see above), set `KAYLEDEX_VERSION` in `.env` to the new version, and run `docker compose up -d`. Database migrations run when the app starts and only go forward, so go back to an older version only from a backup.

### Upgrading to 0.2.0

Version 0.2.0 replaces courses with a curriculum library and enrollments, and the database migration cannot be undone.

1. Back up with `scripts/backup.sh` while the old version is still running. The ZIP and JSON exports in Settings cannot be restored; only this script's archive can.
2. Set `KAYLEDEX_VERSION=0.2.0` in `.env` and run `docker compose up -d`. If `.env` also sets `APP_IMAGE`, remove that line first: it takes precedence over the version.

The migration converts existing records:

- Each curriculum of a course becomes a library entry and an enrollment of the student, with its lessons and their progress. A course without a curriculum becomes a "no fixed end" curriculum named after it. The course name stays as the title on the report card.
- An enrollment from a school year that has ended starts out paused, one from a future year planned, and the others active. Set each one's status on the Learning page.
- Assessments become assignments. Those recorded without a course are kept under an "Other <subject> work" curriculum, which starts out paused.
- Grades are points earned over points possible rather than an average of percentages, so some shift slightly. Each letter of a grade scale now starts at a cutoff.

API clients need updating too: the changelog lists the removed and changed endpoints.

To go back, set `KAYLEDEX_VERSION` to the old version and restore the backup with `scripts/restore.sh`.

## End-to-end tests

`scripts/e2e.sh` builds the image from the checkout, starts it with PostgreSQL, and runs the
browser tests in `e2e/` at desktop and phone widths: first-run setup, logging an activity,
adding a curriculum and a scored assignment, sign-in, the daily routine, entering several scores, subject notes, the
completion review and course records, the state requirements page, report downloads, row menus,
the Settings screens, erasing everything, managing and switching students, the calendar day details and touch target
sizes.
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
