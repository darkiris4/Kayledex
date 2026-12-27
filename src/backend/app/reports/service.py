"""Gathers the facts each report needs. No PDF/CSV concerns here — this module only
reads stored facts (and computes the same derived values used elsewhere: grade-scale
lookups, lesson progress) so every report format sees identical numbers.
"""

from __future__ import annotations

import base64
import uuid
from collections import Counter
from datetime import date, datetime, timezone
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.files import stored_file
from app.core.attendance import ATTENDANCE_STATUSES, partial_day_count, school_days
from app.core.grading import active_scale, grade_of, score_of
from app.curriculum.enrollments import enrollments_in_year
from app.curriculum.official import year_of_record
from app.curriculum.structure import DONE_STATUSES, progress_of
from app.models import (
    Assessment,
    AssignmentStatus,
    CourseRecord,
    Enrollment,
    Family,
    InstructionRecord,
    SchoolDay,
    SchoolYear,
    Student,
    Subject,
    TrackingMethod,
)
from app.models import Settings as FamilySettings

DEFAULT_LOGO_PATH = Path(__file__).parent / "assets" / "kayledex-logo-full.png"


def _file_to_data_uri(path: Path) -> str:
    mime = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
    data = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{data}"


def _resolve_logo_data_uri(family_id: uuid.UUID, db: Session) -> str | None:
    """Family's own uploaded logo wins if set; otherwise the bundled Kayledex mark,
    unless the family turned report branding off entirely (Settings page)."""
    settings_row = db.query(FamilySettings).filter(FamilySettings.family_id == family_id).first()
    if settings_row and not settings_row.report_branding_enabled:
        return None
    if settings_row and settings_row.report_branding_logo_path:
        custom_path = stored_file(settings_row.report_branding_logo_path)
        if custom_path:
            return _file_to_data_uri(custom_path)
    if DEFAULT_LOGO_PATH.is_file():
        return _file_to_data_uri(DEFAULT_LOGO_PATH)
    return None


def report_header(school_year: SchoolYear, db: Session) -> dict:
    return {
        **student_header(school_year.student_id, db),
        "period_heading": "School Year",
        "period_name": school_year.name,
    }


def student_header(student_id: uuid.UUID, db: Session) -> dict:
    student = db.get(Student, student_id)
    family = db.get(Family, student.family_id) if student else None
    return {
        "family_name": family.name if family else "",
        "student_name": student.name if student else "",
        "grade": student.grade_level if student else None,
        "generated_date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "logo_data_uri": _resolve_logo_data_uri(family.id, db) if family else None,
        "date_of_birth": student.date_of_birth if student else None,
        "educator_name": _educator_name(family.id, db) if family else None,
    }


def _educator_name(family_id: uuid.UUID, db: Session) -> str | None:
    return db.scalar(
        select(FamilySettings.parent_educator_name).where(FamilySettings.family_id == family_id)
    )


def attendance_report(school_year: SchoolYear, db: Session) -> dict:
    days = (
        db.query(SchoolDay)
        .filter(SchoolDay.school_year_id == school_year.id)
        .order_by(SchoolDay.date)
        .all()
    )
    minutes_by_day = dict(
        db.execute(
            select(SchoolDay.id, func.coalesce(func.sum(InstructionRecord.duration_minutes), 0))
            .outerjoin(InstructionRecord, InstructionRecord.school_day_id == SchoolDay.id)
            .where(SchoolDay.school_year_id == school_year.id)
            .group_by(SchoolDay.id)
        ).all()
    )

    counts: dict[str, int] = {}
    total_minutes = 0
    rows = []
    for day in days:
        counts[day.status.value] = counts.get(day.status.value, 0) + 1
        minutes = minutes_by_day.get(day.id, 0)
        if day.status in ATTENDANCE_STATUSES:
            total_minutes += minutes
        rows.append({"date": day.date.isoformat(), "status": day.status.value, "minutes": minutes})

    return {
        "counts": counts,
        "total_instructional_days": school_days(
            (day.status for day in days), partial_day_count(school_year.student_id, db)
        ),
        "total_instructional_hours": round(total_minutes / 60, 1),
        "rows": rows,
    }


ALL_CURRICULA = "All curricula"
NO_CURRICULUM = "No curriculum"


def subject_activity_report(school_year: SchoolYear, db: Session) -> list[dict]:
    """A total row for each subject, followed where any curriculum was logged or worked
    on by a row for each and one for the rest. Time is that of days counting toward
    attendance."""
    records = db.execute(
        select(InstructionRecord, SchoolDay.status)
        .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
        .where(SchoolDay.school_year_id == school_year.id)
    ).all()
    assignments = (
        db.query(Assessment)
        .filter(
            Assessment.student_id == school_year.student_id,
            Assessment.status == AssignmentStatus.done,
            Assessment.date >= school_year.start_date,
            Assessment.date <= school_year.end_date,
        )
        .all()
    )
    subject_ids = {record.subject_id for record, _ in records}
    subjects = db.query(Subject).filter(Subject.id.in_(subject_ids)).order_by(Subject.name).all()

    def row(subject: Subject, curriculum_name: str, of: list, work: list) -> dict:
        return {
            "subject_name": subject.name,
            "curriculum_name": curriculum_name,
            "activity_count": len(of),
            "total_minutes": sum(
                record.duration_minutes or 0
                for record, status in of
                if status in ATTENDANCE_STATUSES
            ),
            "assignment_count": len(work),
        }

    results = []
    for subject in subjects:
        of_subject = [r for r in records if r[0].subject_id == subject.id]
        work = [a for a in assignments if a.subject_id == subject.id]
        results.append(row(subject, ALL_CURRICULA, of_subject, work))

        ids = {r[0].enrollment_id for r in of_subject} | {a.enrollment_id for a in work}
        ids.discard(None)
        if not ids:
            continue
        for enrollment in db.query(Enrollment).filter(Enrollment.id.in_(ids)).order_by(
            Enrollment.name, Enrollment.id
        ):
            results.append(
                row(
                    subject,
                    enrollment.name,
                    [r for r in of_subject if r[0].enrollment_id == enrollment.id],
                    [a for a in work if a.enrollment_id == enrollment.id],
                )
            )
        unlinked = [r for r in of_subject if r[0].enrollment_id is None]
        if unlinked:
            results.append(row(subject, NO_CURRICULUM, unlinked, []))
    return results


def _assessments_for_year(enrollment: Enrollment, school_year: SchoolYear, db: Session) -> list[Assessment]:
    """An enrollment may span school years: a year counts the assessments dated in it,
    and those dated in none of the student's school years."""
    other_years = db.scalars(
        select(SchoolYear).where(
            SchoolYear.student_id == school_year.student_id, SchoolYear.id != school_year.id
        )
    ).all()
    assessments = (
        db.query(Assessment)
        .filter(
            Assessment.enrollment_id == enrollment.id,
            Assessment.status == AssignmentStatus.done,
        )
        .all()
    )
    return [
        a
        for a in assessments
        if not any(year.start_date <= a.date <= year.end_date for year in other_years)
    ]


def _official_in_year(school_year: SchoolYear, db: Session) -> dict:
    """The finalised versions this year reports, by enrollment: those of courses
    completed in it."""
    records = db.scalars(
        select(CourseRecord).where(CourseRecord.student_id == school_year.student_id)
    ).all()
    versions = {}
    for record in records:
        version = record.official
        if version is None:
            continue
        year = year_of_record(version.completion_date, school_year.student_id, db)
        if year and year.id == school_year.id:
            versions[record.enrollment_id] = version
    return versions


def report_card(school_year: SchoolYear, db: Session) -> list[dict]:
    """A course with an official record shows what was finalised; any other shows the
    grade of its work as it stands."""
    enrollments = enrollments_in_year(school_year, db)
    titles = Counter(e.course_title for e in enrollments if e.course_title)
    scale = active_scale(school_year.student_id, db)
    versions = _official_in_year(school_year, db)
    with_credit = any(
        versions[e.id].credit_earned is not None for e in enrollments if e.id in versions
    )
    results = []
    for enrollment in enrollments:
        subject = db.get(Subject, enrollment.subject_id)
        assessments = _assessments_for_year(enrollment, school_year, db)
        grade = grade_of(assessments, scale)
        percentage, letter = grade.percentage, grade.letter

        course_name = enrollment.course_title or enrollment.name
        # Several curricula reported under one title are told apart by name.
        if titles[enrollment.course_title] > 1 and enrollment.name != course_name:
            course_name = f"{course_name}: {enrollment.name}"

        version = versions.get(enrollment.id)
        if version:
            course_name = version.title
            percentage = (
                None if version.grade_percentage is None else float(version.grade_percentage)
            )
            letter = version.grade_letter or version.grade_text

        row = {
            "course_name": course_name,
            "subject_name": version.subject_name
            if version
            else (subject.name if subject else ""),
            "percentage": percentage,
            "letter_grade": letter,
            "assignment_count": len(assessments),
        }
        if with_credit:
            earned = version.credit_earned if version else None
            row["credit"] = None if earned is None else float(earned)
        results.append(row)
    return results


def curriculum_progress_report(school_year: SchoolYear, db: Session) -> list[dict]:
    """Lesson progress as it stood at the end of the school year."""
    results = []
    for enrollment in enrollments_in_year(school_year, db):
        if enrollment.tracking != TrackingMethod.lessons:
            continue
        subject = db.get(Subject, enrollment.subject_id)
        progress = progress_of(enrollment, as_of=school_year.end_date)
        results.append(
            {
                "curriculum_name": enrollment.name,
                "course_name": enrollment.course_title or (subject.name if subject else ""),
                "lessons_completed": progress.completed,
                "lessons_total": progress.total,
                "completion_percentage": progress.percentage,
            }
        )
    return results


def daily_activity_log(school_year: SchoolYear, db: Session, start: date | None, end: date | None) -> list[dict]:
    query = (
        db.query(InstructionRecord, SchoolDay, Subject)
        .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
        .join(Subject, InstructionRecord.subject_id == Subject.id)
        .filter(SchoolDay.school_year_id == school_year.id)
    )
    if start is not None:
        query = query.filter(SchoolDay.date >= start)
    if end is not None:
        query = query.filter(SchoolDay.date <= end)

    rows = []
    for record, school_day, subject in query.all():
        rows.append(
            {
                "date": school_day.date.isoformat(),
                "record_type": "Instruction",
                "subject_name": subject.name,
                "description": record.activity_description or "",
                "duration_minutes": record.duration_minutes,
                "completed": record.completed,
                "score": None,
            }
        )

    # Assessments have no SchoolDay row to join against (they're keyed by student + date,
    # per the Calendar's own day-detail logic), so bound them to the school year explicitly.
    assessment_query = (
        db.query(Assessment, Subject)
        .join(Subject, Assessment.subject_id == Subject.id)
        .filter(
            Assessment.student_id == school_year.student_id,
            Assessment.status == AssignmentStatus.done,
            Assessment.date >= school_year.start_date,
            Assessment.date <= school_year.end_date,
        )
    )
    if start is not None:
        assessment_query = assessment_query.filter(Assessment.date >= start)
    if end is not None:
        assessment_query = assessment_query.filter(Assessment.date <= end)

    scale = active_scale(school_year.student_id, db)
    for assessment, subject in assessment_query.all():
        graded = score_of(assessment, scale)
        score = None
        if graded.percentage is not None:
            score = f"{graded.percentage}%"
            if graded.letter:
                score = f"{score} ({graded.letter})"
        rows.append(
            {
                "date": assessment.date.isoformat(),
                "record_type": "Assignment",
                "subject_name": subject.name,
                "description": assessment.name,
                "duration_minutes": None,
                "completed": None,
                "score": score,
            }
        )

    rows.sort(key=lambda r: r["date"])
    return rows


def period_report(student_id: uuid.UUID, start: date, end: date, db: Session) -> list[dict]:
    """A row for each curriculum with anything dated in the range: the points, time and
    lessons dated inside it, beside the grade of the curriculum's whole life."""
    scale = active_scale(student_id, db)
    records = {
        record.enrollment_id: record.official
        for record in db.scalars(
            select(CourseRecord).where(CourseRecord.student_id == student_id)
        )
    }
    enrollments = db.scalars(
        select(Enrollment)
        .where(Enrollment.student_id == student_id)
        .order_by(Enrollment.name, Enrollment.id)
    ).all()
    minutes = dict(
        db.execute(
            select(
                InstructionRecord.enrollment_id,
                func.coalesce(func.sum(InstructionRecord.duration_minutes), 0),
            )
            .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
            .where(
                SchoolDay.student_id == student_id,
                SchoolDay.date >= start,
                SchoolDay.date <= end,
                SchoolDay.status.in_(ATTENDANCE_STATUSES),
                InstructionRecord.enrollment_id.is_not(None),
            )
            .group_by(InstructionRecord.enrollment_id)
        ).all()
    )

    results = []
    for enrollment in enrollments:
        assignments = db.scalars(
            select(Assessment).where(Assessment.enrollment_id == enrollment.id)
        ).all()
        dated = [
            a
            for a in assignments
            if a.status == AssignmentStatus.done and start <= a.date <= end
        ]
        scored = [a for a in dated if a.points_earned is not None and a.points_possible]
        lessons = sum(
            1
            for row in enrollment.progress
            if row.status in DONE_STATUSES
            and row.completed_date
            and start <= row.completed_date <= end
        )
        time = minutes.get(enrollment.id, 0)
        if not (dated or lessons or time):
            continue
        whole = grade_of(assignments, scale)
        percentage, letter = whole.percentage, whole.letter
        version = records.get(enrollment.id)
        if version:
            percentage = (
                None if version.grade_percentage is None else float(version.grade_percentage)
            )
            letter = version.grade_letter or version.grade_text
        results.append(
            {
                "curriculum_name": enrollment.name,
                "subject_name": enrollment.subject.name,
                "lessons_completed": lessons,
                "hours": round(time / 60, 1),
                "assignment_count": len(dated),
                "points_earned": _points(a.points_earned for a in scored),
                "points_possible": _points(a.points_possible for a in scored),
                "curriculum_percentage": percentage,
                "curriculum_grade": letter,
            }
        )
    return results


def _points(values) -> float | None:
    values = [float(v) for v in values]
    return round(sum(values), 2) if values else None
