# Kayledex Changelog

## v0.3.0

A daily routine for one-tap logging and a Today screen in place of the dashboard.

- Feature: a daily routine for each student, edited under Settings: subjects on chosen days of the week, with an optional start time, usual time and curriculum. An item is logged with one tap or skipped for the day, and the previous school day can be repeated. Only what is logged counts.
- Feature: on State Requirements, subjects are mapped by dragging them onto a requirement, or from its list as before, and can be unmapped or moved.
- Feature: the calendar shows the chosen day beside the month on wide screens. A run of days is marked at once, by dragging, with Shift, or with "Mark days", and an activity is moved to another date with its notes and attachments, by dragging or from its menu.
- Feature: lessons are reordered, and assignments moved to another curriculum, by dragging or from their menus.
- Feature: Today shows every student's day when there is more than one.
- Feature: a course record can be finalised, freezing its grade, hours and optional credit as a version. Earlier versions are kept and the record is marked when the work behind it has changed. Report cards use the frozen grade.
- Feature: report cards, progress reports and transcripts can be archived as PDFs with their date and SHA-256 hash, and are part of every backup.
- Feature: hours are shown against a course's credit, at 120 hours to a credit unless changed, and grade scales have a passing cutoff.
- Feature: optional reporting periods, each with a progress report.
- Feature: a transcript of official course records with credit earned, GPA, a grading key, and optional course descriptions and signature line.
- Feature: an optional graduation plan of credits by subject for each student.
- Feature: a curriculum shows about when it would be finished at the recent pace, against an optional target date. Pace can be turned off.
- Feature: an optional shared password for the whole app, set under Settings, off until set. A forgotten one is reset on the server with `python -m app.password`, and a read-only token lets a dashboard tile read the learning summary.
- Feature: a family's backup ZIP or JSON export can be imported into another installation as a new family. Exports from 0.1 cannot be imported.
- Feature: the Time tab of a curriculum's page lists each activity logged against it, with its date and minutes.
- Feature: search across activities, day notes, assignments, lessons, subject notes, the reading log and curricula, with student and date filters.
- Feature: a reading log for each student, under Records.
- Feature: the app can be installed on a home screen when served over HTTPS. Records are not kept on the device, and nothing is logged offline.
- Feature: guided setup has a Back step.
- Change: every screen is redrawn with grouped lists, a sidebar on wide screens and four tabs on phones, with Learning and Records holding what was under separate pages. The theme can follow the device.
- Change: the Today screen replaces the dashboard, with progress through the day's routine, what is waiting in each curriculum, recent days and the catch-up tool.
- Feature: a family setting for whether a partial day counts as a full day, half a day or not at all. It starts as a full day, as before.
- Change: removing an activity, assignment, attachment, note, lesson or routine item takes effect at once with a few seconds to undo, in place of a confirmation.
- Change: applying a library change to a student's copy matches lessons by a key rather than by number. The copy takes the library's order, and progress, notes and linked work stay with their lesson. An exported lesson list carries the keys in a new `key` column; keep it when editing a list.
- Change: on phones, dialogs can be dismissed by swiping down, and the header stays in view.
- Change: "Delete everything" is turned off unless `ALLOW_FACTORY_RESET=true` is set, asks for the word RESET, and writes a backup to `./backups` before erasing.
- Change: attachments are deleted with the activity, assignment or note they belong to, including when a whole school day is deleted, and `scripts/attachment-report.sh` lists records and files that do not match.
- API: `/api/routine` and `GET /api/dashboard/history` are added, `POST /api/quick-log` accepts `start_time`, `GET /api/dashboard` gives the day's `status`, and the exports carry `routine_items` and `routine_skips`.
- API: `GET /api/admin/factory-reset` reports whether erasing is allowed, and `POST` returns the name of the backup, or `403` while it is turned off.
- API: day counts can be fractions where a partial day counts as half, and `week_days` in `GET /api/dashboard/learning` counts attendance days only.
- API: `/api/archived-reports`, `/api/reporting-periods`, `/api/graduation-plan`, `/api/reports/transcript`, `/api/reports/progress` and finalising under `/api/course-records` are added, enrollments carry their credit, target date and projected date, and the exports carry the new records.
- API: `/api/auth`, `/api/import`, `/api/search` and `/api/reading-log` are added, and the exports carry `format_version`, `compliance_profiles` and `reading_log_entries`. While sign-in is on, other routes answer `401` without a session.
- API: `GET /api/enrollments/{id}/activities` is added.
- API: `PUT /api/school-days/range` and `PUT /api/enrollments/{id}/lessons/order` are added, `PATCH /api/instruction-records/{id}` accepts `date`, lessons carry a `key`, and deleting a lesson accepts `key`.
- Deploy: `IMPORT_MAX_MB` in `.env` limits the size of an import, 512 by default, and is passed through by the updated `docker-compose.yml`.
- Deploy: forward-only database migrations run when the app starts, so take a backup with `scripts/backup.sh` before upgrading. An attachment whose activity, assignment or note no longer exists is dropped from the database and named in the app log; its file is kept.
- Deploy: to use "Delete everything", update `docker-compose.yml`, which now mounts `./backups` and passes `ALLOW_FACTORY_RESET`. The app starts without either.
- Fix: a request path could read any file the app could read. Only files of the built frontend are served.
- Fix: text that looks like a formula is written to CSV files as text.
- Fix: typed text in a PDF report is printed as written instead of being read as markup, and the PDF renderer loads no file or address.
- Fix: a failed read or save is reported instead of leaving an empty or unchanged screen, and a null for a required field in an update is ignored instead of failing.
- Fix: the stale `Dockerfile` at the repository root, which built an image without migrations, is removed.

## v0.2.0

A curriculum library with enrollments and lesson progress in place of courses, and navigation reorganised around four places.

- Feature: a curriculum library shared by the family. A curriculum is made from a lesson count or a lesson list (typed, pasted or imported from CSV), tracks lessons, a goal of hours or no fixed end, and can be exported to CSV.
- Feature: each student is enrolled in a curriculum with a copy of their own, which may span school years. An enrollment is planned, active, paused, completed or set aside; lessons can be completed in bulk or excused; and library changes reach a student's copy only when applied.
- Change: courses are replaced by curricula and enrollments. Report cards and curriculum progress are reported for each enrollment in use during the school year.
- Change: deleting a school year keeps its curricula, progress, assessments, activities and attachments. A curriculum in use is archived rather than deleted, and a subject with recorded work cannot be deleted.
- Change: the app has four places (Today, Calendar, Learning and Records). Settings and the student switcher are behind the avatar or at the foot of the sidebar, and Settings is a grouped list of screens.
- Change: rows open their details and keep further actions in a menu; on phones, dialogs open as sheets.
- API: `/api/courses` and `/api/lessons` are removed. `/api/enrollments` is added, and `/api/curricula` now serves the family's library.
- API: assessments and activities take `enrollment_id` and `lesson_number` in place of `course_id`, `curriculum_id` and `lesson_id`.
- API: the JSON and ZIP exports carry `curricula`, `curriculum_lessons`, `enrollments`, `enrollment_lessons`, `lesson_progress` and `enrollment_status_events` in place of `courses` and `lessons`.
- Deploy: a database migration converts courses, curricula and lessons to the library and enrollments. It only goes forward, so run `scripts/backup.sh` before upgrading; going back to v0.1.1 means restoring that backup.
- Change: assessments are now assignments of a curriculum, either to do or done. Work can be added before it is done, ticked off and edited, and only done work appears in reports, on the calendar and toward a testing requirement. Assessments recorded without a curriculum are kept under an "Other <subject> work" enrollment.
- Change: a curriculum's grade is points earned over points possible, shown on its card and on the report card, so existing grades can shift slightly. A grade scale can weight the grade by assignment type.
- Change: each letter of a grade scale is set by the percentage it starts at; cutoffs are unique and the lowest is 0.
- Feature: an activity can be logged against a curriculum and, by choice, its next lesson, which is then completed on the activity's date. Activities can be edited from the calendar, and past ones linked to curricula after a preview.
- Change: the subject activity report lists hours and assignments for each curriculum under its subject, without an average grade. Its hours, and the hours of a curriculum, count the same days as attendance hours, so field trips are left out.
- API: assignments require `enrollment_id`, take `status` (`todo` or `done`) and have a `date` only when done; `weight` is removed. Grade scale bands no longer have `max_percentage`, and category weights must name assignment types and add up to 100 while weighting is on.
- API: the report card gives `percentage`, `letter_grade` and `assignment_count`; the daily activity log labels graded work `Assignment`; enrollments carry `grade_percentage` and `grade_letter`.
- API: `GET /api/quick-log/default` and `/api/instruction-records/past-links` are added, and `/api/quick-log` accepts `enrollment_id` and `lesson_number`.
- Deploy: further database migrations, also forward only, convert assessments to assignments and grade bands to cutoffs. Category weighting starts turned off.
- Feature: a completion review opens when a curriculum reaches full progress, or on finishing early. It marks the curriculum complete, records the course it fulfils, keeps a subject note and offers what to start next, each only when asked. Records has a Courses page for course records, finished curricula without one, and notes.
- API: `/api/course-records`, `/api/subject-notes`, `/api/enrollments/{id}/review` and `/api/enrollments/{id}/lessons/excuse-rest` are added, enrollments carry `review_due` and `completion_summary`, and the exports carry `course_records` and `subject_notes`.
- API: `GET /api/dashboard/grades` is removed. `GET /api/dashboard/learning` replaces it, with progress and any grade for each active curriculum and no overall or subject grade. Dashboards that use `/api/dashboard/grades`, such as a Homepage tile, need updating.
- Fix: a damaged image is no longer accepted as the report logo, where it broke report downloads.
- Fix: the full backup includes student photos, the report logo and the mappings of subjects to state requirements.
- Fix: the report logo can only be set to an uploaded logo, stored file names cannot reach outside the attachments directory, and attachment names in the backup carry no directories.
- Deploy: one more forward-only database migration adds course records and subject notes.
- Change: Learning lists active curricula under their subjects, with progress, time and any grade, and no subject or overall grade. Each curriculum has a page of its own for its status, time, assignments, lessons and completion review, where assignments are now added and several scores can be entered in one list.
- Feature: a subject note can be written without a curriculum, dated, linked to one later and given attachments. Notes are added from a subject on Learning and from the Courses page under Records.
- API: `POST /api/subject-notes` also accepts `student_id` and `subject_id` in place of `enrollment_id`, `PATCH` can change the date, subject and curriculum of a note, and `/api/attachments` accepts `subject_note` as an `associated_type`.
- Fix: "Download All" reports works for a school year whose name has quotes or non-Latin characters.
- Deploy: one more forward-only database migration lets subject notes carry attachments.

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
