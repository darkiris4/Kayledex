# Kayledex Changelog

## v0.1.2

Security fixes to 0.1.1. Upgrading is recommended for every installation.

- Security: a request path could read any file the app could read. Only files of the built frontend are served.
- Security: typed text in a PDF report is printed as written instead of being read as markup, and the PDF renderer loads no file or address.
- Security: the report logo can only be set to an uploaded logo, stored file names cannot reach outside the attachments directory, and attachment names in the backup carry no directories.

## v0.1.1

Fixes to the compliance checklist, assessment entry and factory reset, and easier use on touch screens.

- Fix: a family created on a running installation gets the standard grade scale without a restart.
- Security: the frontend build tool is updated past a critical advisory.
- Fix: a new assessment starts as Assignment rather than Test, so it no longer satisfies a testing requirement by default.
- Fix: requirements that are not evaluated no longer show as satisfied, and instructional hours count the same days as the Attendance report.
- Change: on touch screens, controls have targets of at least 44px; reduced-motion settings are honoured.
- API: `POST /api/admin/factory-reset` requires the JSON body `{"confirm": "RESET"}`.
- API: `satisfied` in the compliance report is `null` for a requirement that is not evaluated.
- Deploy: a database migration adds indexes. Migrations run when the app starts and only go forward, so take a backup with `scripts/backup.sh` before upgrading.

## v0.1.0

The first tagged release: the app as it stands, so every installation has a known starting point.

- Feature: quick daily logging of a subject, an activity and a duration, a calendar day view for filling in past days, a catch-up tool that records one activity across a date range, and a guided setup for a new installation.
- Feature: multiple students, school years, subjects, courses, curricula and lessons, with progress shown for each curriculum.
- Feature: assessments with points, a configurable grade scale, and the letter grade derived from the scale, so changing the scale updates every grade.
- Feature: a calendar with a status for each day (instructional, partial, holiday, vacation, sick, field trip and others), configurable colours, and assessments and completed lessons shown on their day.
- Feature: attendance by instructional days and hours, and state compliance profiles with a checklist of what is documented. The Illinois profile ships; others can be added under `compliance/US/<state>/`.
- Feature: five reports as PDF and CSV (attendance, subject activity, report card, curriculum progress and daily activity log), with a logo of your own or the Kayledex mark, downloadable together as one ZIP.
- Feature: file attachments on activities and assessments, including a document scanner that captures a page with the camera. The scanner needs a secure connection (HTTPS, or localhost), so its button is hidden when the app is served over plain HTTP from another address.
- Feature: a full backup as a ZIP (data and attachment files), JSON and CSV exports, and `scripts/backup.sh` and `scripts/restore.sh` to back up and restore the whole server.
- Feature: light and dark themes with accent and background presets, and a layout for phones.
- Feature: Settings shows the version that is running.
- API: `GET /api/version` returns the version of the running image; `GET /api/dashboard/grades` returns a flat grade summary for a student, for dashboards.
- Change: `docker-compose.yml` pulls the image version named by `KAYLEDEX_VERSION` instead of `latest`, and `.env.example` sets `KAYLEDEX_VERSION` where it used to set `APP_IMAGE`. An existing `.env` that still sets `APP_IMAGE=ghcr.io/darkiris4/kayledex:latest` keeps following `latest` until that line is removed.
- Security: there is no sign-in. Run Kayledex on a trusted network, or behind a reverse proxy that requires one.
- Deploy: set `TZ` in `.env` to the family's timezone, so that "today" is right. Database migrations run when the app starts and only go forward, so take a backup with `scripts/backup.sh` before upgrading, and go back to an older version only from a backup.
