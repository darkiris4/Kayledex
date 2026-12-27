# Homeschool Recordkeeping Platform — Product Specification

## 1. Product Overview

**Working Name:** TBD

A self-hosted, open-source homeschool recordkeeping and academic management platform designed to make daily homeschool documentation extremely fast while providing professional, official-looking academic and attendance reports.

The application will be:

- FOSS
- Self-hosted
- Docker-native
- Web-based
- Responsive/mobile-friendly
- PostgreSQL-backed
- Usable without authentication
- Designed for one or multiple students
- Designed to support multiple homeschool approaches and curricula
- Configurable for different state requirements
- Capable of generating formal academic records suitable for submission to appropriate offices

The system must not hard-code Illinois-specific assumptions into the core application. Instead, state-specific requirements will be represented through configurable Compliance Profiles.

## 2. Product Philosophy

The application should follow five principles:

### 2.1 Logging must be effortless

Recording a normal homeschool day should take seconds rather than minutes.

### 2.2 The system records education, not bureaucracy

The core data model should describe what the student actually did. State-specific requirements determine how that information is interpreted and reported.

### 2.3 Flexibility over rigid curriculum models

Homeschoolers frequently mix:

- Multiple curricula
- Self-created lessons
- Projects
- Books
- Online resources
- Field trips
- Informal instruction

The application must support all of these.

### 2.4 Configuration over assumptions

Where homeschool practices vary, behavior should generally be configurable through application settings.

Examples:

- Minimum instructional hours
- Minimum instructional days
- Attendance rules
- Grade calculation
- Curriculum tracking
- Subject requirements

### 2.5 User owns the data

The application must not require a cloud account or external service. Data should be exportable and portable.

## 3. Target Users

Primary users:

- Homeschool parents
- Homeschool families
- Homeschool co-ops
- Independent educators

The initial deployment will support a single family but the architecture must support multiple students.

Future possibilities include:

- Homeschool organizations
- Umbrella schools
- Educational consultants
- Multi-family deployments

These should not complicate the initial user experience.

## 4. Deployment Requirements

### 4.1 Runtime

The application must run using Docker.

Minimum deployment should ideally be:

```
Docker Compose
    │
    ├── Application
    │
    └── PostgreSQL
```

Avoid unnecessary infrastructure in the initial release. Redis, object storage, message queues, etc. should only be introduced when an actual requirement exists.

### 4.2 Database

PostgreSQL is the required persistent database. The database must contain all authoritative application data. Database migrations must be supported from the beginning.

### 4.3 Network

The application is intended to operate primarily on a private/home network. Authentication is not required. One shared password for the whole installation can be turned on; it is off until set. There are no accounts or roles.

The application should not depend on:

- SaaS authentication
- Cloud APIs
- External databases
- Internet connectivity

The application should remain fully functional when Internet access is unavailable.

## 5. User Interface

The UI is a major product requirement. It should be:

- Modern
- Clean
- Minimal
- Responsive
- Touch-friendly
- Tablet-friendly
- Mobile-friendly
- Accessible
- Fast

The UI should avoid looking like traditional school administration software. The primary workflow should feel closer to a modern productivity application.

### 5.1 UI Terminology vs. Domain Model

The domain model and backend use precise, architecture-level terms (e.g. **Compliance Profile**, **Instructional Day/Hour**, **Non-Instructional**) because those names need to be exact for the code, the database schema, and state-compliance logic to stay unambiguous.

The user-facing UI does not need to use the same words. Where a domain term would read as jargon to a parent, the frontend relabels it in plain language while the backend keeps its precise name. Mappings established so far:

| Domain / backend term         | UI label               |
|--------------------------------|-------------------------|
| Compliance Profile             | State Requirements      |
| Instructional day(s)           | School day(s)           |
| Instructional hour(s) / time   | Hours logged / Logged   |
| Non-instructional (status)     | Day Off                 |
| Enrollment                     | Curriculum (a student's)|
| Curriculum (library entry)     | Curriculum Library entry|
| Assessment                     | Assignment              |

Formal PDF reports (§26–27) are the one deliberate exception: because those documents may be submitted to a state office or co-op, they keep the state's own official terminology (e.g. "instructional days") rather than the app's plain-language UI labels.

Extend this table any time a new domain term gets a different UI label, so the two don't drift silently out of sync.

## 6. Dashboard

The dashboard is the primary landing page. It should provide a quick overview of the current school year.

Example:

```
2026–2027 School Year

Jane Doe
4th Grade

Today
──────────────────────────────────

✓ Math                 45 min
✓ Reading              30 min
✓ Science              50 min
+ Add Subject

──────────────────────────────────

Today
2h 05m logged

This Week
5 school days
9h 42m logged

This Year
168 school days
```

The exact visual design is implementation-specific. (Labels here follow the UI wording from §5.1, not the underlying domain terms.)

## 7. Quick Logging

A Quick Log workflow is a core feature. The user should be able to record a typical activity with minimal interaction.

Example:

```
+ Log School

Subject
[ Math ]

Activity
[ Saxon Math Lesson 38 ]

Duration
[ 45 minutes ]

Completed
[ ✓ ]

Notes
[ __________________ ]

Save
```

The user should also be able to create a generic record:

```
Subject: Math
Duration: 45 minutes
```

without specifying curriculum or lesson information.

## 8. School Days

A school day is a first-class domain object. Each day should support:

- Date
- Student
- Status
- Instructional time
- Notes
- Instruction records
- Attendance classification

Possible statuses should include at minimum:

- Instructional
- Partial
- Non-instructional (shown in the UI as "Day Off" — see §5.1)
- Holiday
- Vacation
- Sick
- Field Trip
- Other

The exact meaning of each status should be configurable.

## 9. Attendance

The system must support both:

- **Instructional days** — counting a day as a school day.
- **Instructional hours** — tracking the amount of educational time performed.

The user must be able to configure which metric is relevant.

Example:

```
Attendance Settings

Track school days              ✓
Track hours logged             ✓

Minimum hours per day
[ Configurable ]

Minimum school days
[ Configurable ]
```

(UI labels per §5.1 — the underlying settings are still `track_instructional_days` / `track_instructional_hours`.)

The application must not assume that every state uses a fixed number of instructional days or hours.

## 10. Retroactive Logging

Users must be able to:

- Add previous school days
- Modify previous days
- Add activities to previous days
- Correct attendance
- Modify grades
- Modify curriculum progress

Historical records must remain editable.

## 11. Students

The application must support multiple students. Each student should have:

- Name
- Date of birth
- Grade level
- Student identifier (optional)
- Start date
- Active/inactive status
- School years

The UI should make the active student obvious.

## 12. School Years

A student may have multiple school years. A school year frames attendance, planning and reporting. It contains:

- Name
- Start date
- End date
- Grade (the grade the family places the student in; informational only)
- Active status
- Attendance configuration
- State requirements
- School days
- Reports

Example:

```
2026–2027
Grade 4
August 24, 2026 – May 28, 2027
```

School years must not be tied to calendar years.

A school year owns no curricula or courses. A curriculum under way continues from one year into the next, and deleting a school year keeps its days, activities, assignments, progress and attachments. A student always has at least one school year.

## 13. Subjects

Subjects are configurable.

Examples:

- Mathematics
- Language Arts
- Reading
- Science
- Social Studies
- History
- Fine Arts
- Music
- Physical Education
- Health
- Foreign Language
- Religious Studies
- Custom subjects

Subjects must support:

- Name
- Description
- Icon
- Display color
- Active/inactive
- State/compliance mappings

Subjects must not be hard-coded. A subject with recorded work (a library entry, a curriculum of a student, an activity, an assignment, a course record or a note) cannot be deleted.

A subject has no grade, level or progress of its own.

### 13.1 Subject Notes

A subject note is an optional plain note about a student in a subject, for things such as a placement test, a standardized assessment result, a parent's observation or knowledge shown outside any curriculum. It has:

- Student
- Subject
- Date
- Text
- A curriculum of the student in that subject (optional)
- Attachments (optional)

A note is not an official record: it can be edited and deleted, records no proficiency, and is never created automatically. Notes are written from a subject on the Learning page, from Records, or as the last step of a completion review (§15.1). A count of notes appears only where notes exist.

## 14. Curriculum Library

Instruction is recorded in three layers: a reusable **curriculum** in the family's library, a student's **enrollment** in it (§15), and, only when wanted, an official **course record** (§15.2).

A curriculum is an editable template shared by all of the family's students. It has:

- Subject
- Name
- Publisher (optional)
- Grade level (optional)
- Description (optional)
- Tracking method
- Lessons, where it is tracked by lessons

Tracking is one of:

- **By lessons**
- **Toward a goal** of hours
- **No fixed end**

A lesson-based curriculum is created either quickly, from a lesson count that yields numbered lessons, or in detail, from a lesson list typed, pasted or imported from CSV. A detailed list may give each lesson a unit, name, description, estimated duration and assignment templates. The list can be exported as the same CSV.

A curriculum that no student has used can be deleted. One in use is archived instead, and can be restored.

Curriculum is optional: an activity never needs one (§17).

## 15. Enrollments

An enrollment is one student working through one curriculum. It belongs to no school year.

- It holds its **own copy** of the curriculum's structure, and the time of copying.
- Status is planned, active, paused, completed or set aside, with a dated history.
- It has a start date, a completion date and an end reason.
- A student may have several active enrollments in one subject, and repeating a curriculum is another enrollment.
- Starting at lesson N excuses lessons 1 to N-1.
- An enrollment started from a completion review records the one it followed.

Editing the library never changes an enrollment on its own. When a curriculum in active use is edited, one prompt offers to apply the change to those copies. Lessons map by number: progress stays with its number, and a lesson with progress, notes or linked work is kept even when the library no longer has it.

An enrollment with progress, lesson notes, assignments, activities or a course record cannot be removed; it is set aside.

The Learning page lists the active enrollments grouped by subject, each with its progress, time and, where it has scored work, its grade. Each enrollment has a page of its own holding its assignments and lessons.

### 15.1 Completion Review

Completion is the parent's decision, supported by evidence. A review opens when an enrollment reaches full progress (every required lesson done, or the goal of hours reached), on finishing early, or on choosing the completed status. Nothing is recorded without being asked for, and a dismissed review returns only if the lessons change.

The review asks three independent questions:

1. **Is it complete?** It shows the lessons done, mastered, excused and outstanding, the scored work and its grade, and the time logged. Outstanding lessons can be excused in one step. Confirming records the completion date and keeps a summary of that evidence.
2. **Does it fulfil a course?** A yes creates a course record under a suggested name that the parent can change.
3. **Add a note?** An optional subject note (§13.1).

After completion it offers what to start next: curricula the family started after this one before, then other library entries of the subject, then a new curriculum. There is no series to set up, and nothing prevents skipping ahead, repeating or changing publisher.

### 15.2 Course Records

A course record is the family's statement that a completed enrollment fulfilled a course. It has a name, subject, grade level and completion date, and its hours and grade are derived from the enrollment. There is at most one for an enrollment, and it can be renamed or removed without touching the work behind it.

**Official records.** Finalising a record whose curriculum is complete freezes its name, subject, grade level, completion date, grade, hours, optional credit and the grade scale's bands as a version. The grade scale has a passing cutoff (60 percent unless changed), from which the credit earned is proposed; the family decides. A curriculum with no scored work takes a typed grade or reads "Completed". The work stays editable: a version changes only by finalising again, which adds another and keeps the earlier ones, and a record whose work has changed since is marked. Removing a record removes its versions. A version can carry an honors or AP level, and marks work below ninth grade as high school work.

**Credit hours.** A curriculum whose record has a credit shows its hours against the family's hours per credit (120 unless changed). The figure is advisory and awards nothing.

**Archived reports.** Report cards, period progress reports and transcripts can be kept as generated PDF files, each with its date and SHA-256 hash. They are part of every backup.

Completed curricula without a record are listed under Records, where a record can be created at any later time.

### 15.3 Graduation Plan

Each student can have an optional plan of credits by subject, the family's own goal and separate from state requirements. A category names the credits wanted and the subjects that count, each subject in one category at most. Official records with credit earned fill it, under the same ninth-grade rule as the transcript.

### 15.4 Reporting Periods and Pace

A family can define named date ranges, for one student or all, each with a progress report of the lessons, hours, assignments and points dated in it beside each curriculum's grade. They own no work and need not match a school year.

An active curriculum with required lessons or a goal of hours shows about when it would be finished at the pace of recent school days, and optionally how that compares with a target date. Nothing is scheduled, and pace can be turned off.

## 16. Lessons and Progress

Lessons are the numbered items of a lesson-based curriculum:

```
Saxon Math 4
 ├── Lesson 1
 ├── Lesson 2
 ├── Lesson 3
 ...
 └── Lesson 120
```

A lesson may have a name, unit, description, expected duration, assignment templates and, on a student's copy, notes.

A student's status for a lesson is Not started, In progress, Completed, Mastered, Skipped or Excused (with an optional reason).

Progress is derived, never typed:

- Required lessons are all lessons less the excused ones.
- Done lessons are the completed and mastered ones.
- Progress is done over required. In progress and Skipped lessons remain outstanding.
- The next lesson is the lowest numbered one that is Not started or In progress.

Lessons can be completed through a given number, or excused over a range. Lessons completed in bulk without a date mark no school day.

Lessons must not be required to log an activity.

## 17. General Activities

Users must be able to log activities without curriculum.

Example:

```
Science
Activity:
"Built a model of the solar system"

Duration:
90 minutes

Notes:
"Worked on planet sizes and relative distances."
```

This is a fundamental requirement because homeschool education is not always curriculum-driven.

## 18. Instruction Records

An instruction record represents something that actually occurred. It may contain:

- Student and school day
- Subject
- Enrollment
- Lesson
- Activity description
- Duration
- Start time
- End time
- Completion status
- Notes
- Attachments

Most fields should be optional. The simplest valid record should be:

- Date
- Student
- Subject

A record linked to an enrollment takes its subject. A lesson is linked only by choice, and a completed activity linked to a lesson completes it on the activity's date. Deleting the activity leaves the lesson complete.

When a subject is logged, the active curriculum of that subject used most recently is offered, and can be changed or left out. Past activities can be linked to curricula after a preview, where the subject had exactly one curriculum in use on the day.

Hours of a curriculum, like attendance hours, count the days that count toward attendance.

## 19. Time Tracking

The application must support multiple tracking modes.

- Duration — `45 minutes`
- Start/end — `09:15 → 10:00`
- No time tracking

The user should be able to disable duration tracking. This should be configurable.

## 20. Assessments

An assessment is presented as an **assignment**. It belongs to an enrollment, which gives its subject, and optionally to one of its lessons.

Types:

- Assignment
- Quiz
- Test
- Project
- Oral assessment
- Other/custom

Fields:

- Name
- Status: to do or done
- Date (the day the work was done, so empty while it is to do)
- Type
- Points earned
- Points possible
- Notes
- Attachments

Percentage and letter are derived. Work with a score is done. Only done work appears in reports, on the calendar and toward a testing requirement. Scores for several assignments of a curriculum can be entered in one list.

## 21. Grade Calculation

The application must support automatic grade calculation.

A grade belongs to an enrollment: points earned over points possible across its done, scored assignments.

```
percentage = total points earned / total points possible × 100
```

Weighting by assignment type is optional and off by default. Each type's ratio of points is weighted, and the result is re-normalised over the types that have scored work. Weights must add up to 100.

```
Assignment    20%
Quiz          20%
Test          40%
Project       20%
```

The percentage is rounded once, to one decimal, and the displayed value and the letter both use it.

Letter-grade mappings must be configurable. Each letter is set by the percentage it starts at; cutoffs are unique and the lowest is 0.

```
A+  97
A   93
A-  90
B+  87
...
```

The application must not assume that every homeschool uses the same grading scale.

There is no subject grade and no overall grade. Grades are not averaged across curricula.

## 22. Compliance System

Compliance is a core architectural component. The application must support Compliance Profiles.

Example:

```
Compliance Profile
Illinois Homeschool
```

A profile may define:

- Required subjects
- Attendance requirements
- Instructional-hour requirements
- Instructional-day requirements
- Testing requirements
- Recordkeeping recommendations
- Reporting requirements
- Grade-level expectations
- State-specific mappings

## 23. State Profiles

The application should eventually support all U.S. states. State-specific information should be stored separately from the core application.

Example:

```
Compliance Profiles

Illinois
Texas
California
Florida
New York
...
```

Each profile should contain:

- State
- Profile version
- Last verified date
- Source URLs
- Requirements
- Notes
- Disclaimer

State profiles should be version-controlled and ideally stored as data/configuration rather than embedded application logic.

## 24. Compliance Sources

Each legal/compliance requirement should record its source.

Example:

```
Requirement:
Required instructional subjects

Source:
Illinois State Board of Education

Source URL:
...

Last Verified:
2026-08-21
```

The application must distinguish between **official requirements** and **recommended recordkeeping practices**.

The application should include an appropriate disclaimer that compliance information is informational and should not be treated as legal advice.

## 25. Compliance Dashboard

The application should provide a compliance overview. In the UI this is the **State Requirements** page (nav label and route both use that name — see §5.1).

Example:

```
Illinois Homeschool

✓ Mathematics documented
✓ Language Arts documented
✓ Science documented
✓ Social Science documented
✓ Fine Arts documented
✓ Physical Development & Health documented

Attendance
✓ 168 instructional days recorded

Records
✓ Attendance records
✓ Subject records
✓ Assessments
✓ Grades
```

The exact rules depend on the active compliance profile.

## 26. Reporting

Reporting is a first-class feature. Reports must support filtering by:

- Student
- School year
- Date range
- Subject
- Curriculum
- Report type
- Custom filters

Built-in reports should include:

**Attendance Report** — shows instructional days, partial days, non-instructional days, instructional hours, date-by-date attendance.

**Subject Report** — shows subjects, time spent, activities and assignments, broken down by curriculum, without grades.

**Academic Report Card** — shows each curriculum in use during the school year, with its grade and percentage. Assignments dated in that year, or in no school year, count. A course finalised with a completion date in that year shows the frozen grade, and any credit.

**Progress Report** — shows what is dated in a reporting period, by curriculum.

**Transcript** — shows the student's official course records by year, with final grades, credit earned, cumulative GPA, a grading key, and optionally course descriptions and a signature line. The GPA is on a 4.0 scale, weighted by credit, over records with a credit and a letter grade from A to F, with plus and minus worth 0.3 up to 4.0. A weighted GPA adds 0.5 for honors and 1.0 for AP courses whose credit was earned. Courses below ninth grade are left off unless marked as high school work.

**Curriculum Progress** — shows curriculum, lessons completed, lessons required and completion percentage, as they stood at the end of the school year.

**Daily Activity Log** — shows every instructional record within a selected period.

**Assessment Report** — shows assessment, date, subject, score, grade.

**Portfolio Report** — combines activities, narrative notes, assessments, attachments, work samples.

A reading log lists each student's books with title, author, dates and notes. It adds no hours, attendance or progress. It is searched and exported, but no report includes it yet.

**State Compliance Report** — generates a report based on the active Compliance Profile.

## 27. Report Appearance

Reports must look professional and suitable for official recordkeeping. Reports should include:

- Student information
- School year
- Report title
- Date generated
- Relevant parent/educator information
- Tables
- Totals
- Page numbers
- Optional signature area

PDF is the primary formal report format. CSV export should also be available. Additional export formats may be added later.

## 28. Data Export

Users must always be able to export their data.

At minimum:

**Full backup** — a portable archive containing structured database data, attachments, metadata, and generated reports where applicable.

**CSV** — for major entities such as attendance, activities, assignments, subjects, curricula, enrollments, lesson progress, course records, subject notes and the reading log.

**JSON** — a machine-readable complete export.

## 29. Data Import

The application should eventually support:

- Full application backup restoration
- JSON import
- CSV import

Import operations should validate data before modifying the database.

Built so far: a family's backup archive, or its JSON export without the files, is added to an installation as a new family with new ids. It is checked and described before anything is stored, and nothing already there is changed or merged. Merging and CSV import are not built.

## 30. Attachments

The architecture should support attachments even if attachment functionality is not part of the first MVP.

Possible attachments:

- PDFs
- Images
- Worksheets
- Scanned assignments
- Photos
- Documents

Attachments are associated with:

- Activities
- Assignments
- Subject notes

## 31. Calendar

A calendar should provide a visual overview of the school year. It should show:

- Instructional days
- Partial days
- Holidays
- Vacation
- Other non-instructional days

Users should be able to click a day to view/edit its records.

The calendar should support:

- Month view
- Year overview

A week view can be added if useful.

## 32. Search

The application should eventually support global search. Searchable content should include:

- Activities
- Notes
- Lessons
- Assessments
- Curriculum
- Students
- Dates

Example:

```
Search "fractions"
```

could return every activity, lesson, assessment, and note mentioning fractions.

Built: full-text search of one family's activities, day notes, assignments, lessons, subject notes, reading log and curricula, filtered by student and by dates. Words are matched from their beginnings.

## 33. Settings

Settings should control behavior rather than forcing assumptions.

Settings categories:

- **Family** — Family name, Parent/educator information, Students, Student defaults
- **School** — School year, Calendar, Instructional days, Attendance
- **Grading** — Grade scale, Weighted grading, Letter grades
- **Curriculum** — Curriculum tracking enabled/disabled
- **Time Tracking** — Duration, Start/end, Disabled
- **Compliance** (UI label: "State Requirements" — see §5.1) — State, Compliance profile, Custom requirements
- **Reports** — Report branding, Header, Footer, Signature information
- **Data** — Export, Import, Backup, Restore

## 34. Branding

Because the application is intended to become a real FOSS product, reports should support basic customization.

Possible settings:

- Family/school name
- Logo
- Address
- Contact information
- Parent/teacher name
- Report footer

The application itself should retain its own product branding.

## 35. Accessibility

Accessibility should be considered from the beginning.

Target:

- Keyboard navigation
- Screen-reader compatibility
- Appropriate ARIA semantics
- Sufficient contrast
- Large touch targets
- Responsive layout
- Clear error messages

## 36. Internationalization

The initial release can target the United States and English. However, the architecture should avoid hard-coding:

- Date formats
- Currency
- Grade names
- State names
- Language strings

Localization can be added later.

## 37. Security

The initial deployment does not require authentication. However, security practices should still include:

- Parameterized database queries
- Input validation
- CSRF protection where applicable
- Secure file handling
- Content-type validation
- Safe PDF generation
- No arbitrary command execution
- No unnecessary external network access

The application should be safe to place behind a reverse proxy later. Authentication should be architecturally possible without requiring it in the MVP.

With the shared password on, every API route and download needs a signed-in browser, changes carry a CSRF token, and repeated wrong passwords are refused for a while. A read-only token reads the learning summary for a dashboard tile and nothing else.

## 38. Privacy

The application should be privacy-first. By default:

- No analytics
- No telemetry
- No external API calls
- No cloud synchronization
- No user account
- No advertising
- No data collection

All homeschool data remains under the user's control.

## 39. AI

AI is not required for the core product. The architecture may eventually support optional AI-assisted functionality such as:

- Converting natural-language notes into structured activities
- Generating narrative report comments
- Summarizing a school year
- Suggesting subject classifications
- Generating curriculum summaries

AI features must be optional and must not make the application dependent on an external AI provider.

## 40. Technology Direction

The implementation should use modern, well-supported technologies.

Recommended direction:

**Frontend**
- React
- TypeScript
- Tailwind CSS
- Modern component library such as shadcn/ui
- PWA support

**Backend**

A strongly typed API framework. Candidate: TypeScript/Node.js, or another well-supported language/framework if implementation considerations make it preferable.

**Database**
- PostgreSQL

**Containerization**
- Docker
- Docker Compose

**Reporting**

Server-side PDF generation.

## 41. Suggested Initial Domain Model

Core entities:

- Family
- Student
- SchoolYear
- Subject
- Curriculum
- CurriculumLesson
- Enrollment
- EnrollmentLesson
- LessonProgress
- CourseRecord
- SubjectNote
- SchoolDay
- InstructionRecord
- Activity
- Assessment
- Grade
- AttendanceRecord
- ComplianceProfile
- ComplianceRequirement
- Report
- ReportTemplate
- Attachment

Relationships should be designed so that a single student can have multiple school years, curricula are shared by a family's students through their own enrollments, and an enrollment can span school years. Removing a school year or archiving a curriculum removes no instruction history.

## 42. MVP

The first release should include:

**Core**
- Docker deployment
- PostgreSQL
- Student management (multiple students)
- School years
- Subject management
- Daily logging (Quick Log, retroactive entry)
- Calendar
- Attendance
- Duration tracking
- Notes
- Dashboard

**Academic**
- Curriculum library and enrollments
- Lesson progress
- Course records and subject notes
- Official course records, credits and transcripts
- Assessments
- Basic grades
- Configurable grade scale

**Reports**
- Attendance
- Subject activity
- Academic report card
- Curriculum progress
- Daily activity report
- PDF export

**Configuration**
- School-year settings
- Attendance settings
- Time-tracking settings
- Grade settings
- Curriculum settings

**Data**
- PostgreSQL persistence
- JSON export
- CSV export
- Backup/restore foundation

## 43. Post-MVP

**Release 2**
- Advanced grade calculation
- Portfolio reports
- Attachments
- Advanced PDF customization
- Search
- State compliance profiles
- Compliance dashboard

**Release 3**
- State-specific report templates
- Additional state profiles
- Import/export improvements
- PWA/offline enhancements
- Advanced curriculum management
- Custom report builder

**Future**
- Optional AI assistance
- Multi-family deployments
- Authentication
- Multiple educators
- Collaboration
- Plugin architecture
- Internationalization

## 44. FOSS Project Requirements

The project should be designed for public GitHub release from the beginning.

The repository should eventually contain:

```
/docs
/src
/database
/compliance
/reports
/docker
/tests
```

Additional documentation:

- README
- Installation guide
- Docker deployment guide
- Configuration guide
- User guide
- Developer guide
- Database architecture
- API documentation
- Compliance profile contribution guide
- State-profile verification methodology
- Backup/restore documentation

The project should use an OSI-approved open-source license. License selection should be made before public release.

## 45. Compliance Data Contribution Model

State profiles should be independently maintainable. A contributor should be able to submit:

```
/compliance
    /US
        /IL
        /TX
        /CA
        /FL
        ...
```

Each profile should include:

- Requirements
- Sources
- Verification date
- Version
- Notes
- Disclaimer

Pull requests modifying legal/compliance information should require explicit review. This prevents random contributors from accidentally changing a legal requirement without review.

## 46. Non-Goals

The initial application is not intended to be:

- A full LMS
- A virtual classroom
- A video-conferencing system
- A curriculum marketplace
- A lesson-planning replacement
- A student social network
- A cloud SaaS product
- A mandatory AI application

The focus is: record what was taught, understand academic progress, document attendance, and produce professional records.

## 47. Product Success Criteria

The application should satisfy the following tests.

**Daily use** — A parent can record a typical subject in under 30 seconds.

**End of day** — A parent can document a complete school day in under two minutes.

**Retroactive entry** — A parent can recreate a previous school day without fighting the interface.

**Reporting** — A parent can generate an official-looking report for an arbitrary date range in a few clicks.

**Flexibility** — The system can represent "Saxon Math + library books + YouTube science + field trip + parent-created activities" without requiring workarounds.

**State support** — Adding a new state's requirements should not require modifying the core education data model.

**Ownership** — A user can export their complete data and move to another installation.

**Deployment** — A technically competent user can deploy the application with `docker compose up -d`.

## 48. Core Design Principle

The most important architectural rule for the entire project is:

> The application records facts; configuration determines interpretation.

For example:

- Fact: Jane received 90% on a mathematics assessment.
- Fact: Jane received 45 minutes of mathematics instruction on August 21.
- Fact: August 21 was marked as an instructional day.

The application doesn't inherently decide whether that constitutes sufficient homeschooling. The active school-year configuration and Compliance Profile determine how those facts are interpreted and presented.

That separation is what allows the same application to work for Illinois, Texas, California, New York, or any other jurisdiction without turning the codebase into a giant collection of state-specific exceptions.
