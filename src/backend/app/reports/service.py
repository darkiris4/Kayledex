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

from app.core.config import settings as app_config
from app.core.grading import compute_grade
from app.curriculum.enrollments import enrollments_in_year
from app.curriculum.structure import progress_of
from app.models import (
    Assessment,
    AssignmentStatus,
    Enrollment,
    Family,
    InstructionRecord,
    SchoolDay,
    SchoolDayStatus,
    SchoolYear,
    Student,
    Subject,
    TrackingMethod,
)
from app.models import Settings as FamilySettings

ATTENDANCE_STATUSES = (SchoolDayStatus.instructional, SchoolDayStatus.partial)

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
        custom_path = Path(app_config.attachments_dir) / settings_row.report_branding_logo_path
        if custom_path.is_file():
            return _file_to_data_uri(custom_path)
    if DEFAULT_LOGO_PATH.is_file():
        return _file_to_data_uri(DEFAULT_LOGO_PATH)
    return None


def report_header(school_year: SchoolYear, db: Session) -> dict:
    student = db.get(Student, school_year.student_id)
    family = db.get(Family, student.family_id) if student else None
    return {
        "family_name": family.name if family else "",
        "student_name": student.name if student else "",
        "grade": student.grade_level if student else None,
        "school_year_name": school_year.name,
        "generated_date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "logo_data_uri": _resolve_logo_data_uri(family.id, db) if family else None,
    }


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
        "total_instructional_days": sum(counts.get(s.value, 0) for s in ATTENDANCE_STATUSES),
        "total_instructional_hours": round(total_minutes / 60, 1),
        "rows": rows,
    }


def subject_activity_report(school_year: SchoolYear, db: Session) -> list[dict]:
    subject_ids = db.scalars(
        select(InstructionRecord.subject_id)
        .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
        .where(SchoolDay.school_year_id == school_year.id)
        .distinct()
    ).all()
    subjects = db.query(Subject).filter(Subject.id.in_(subject_ids)).all() if subject_ids else []

    results = []
    for subject in subjects:
        activity_count, total_minutes = db.execute(
            select(func.count(InstructionRecord.id), func.coalesce(func.sum(InstructionRecord.duration_minutes), 0))
            .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
            .where(SchoolDay.school_year_id == school_year.id, InstructionRecord.subject_id == subject.id)
        ).one()

        assessments = (
            db.query(Assessment)
            .filter(
                Assessment.student_id == school_year.student_id,
                Assessment.subject_id == subject.id,
                Assessment.status == AssignmentStatus.done,
                Assessment.date >= school_year.start_date,
                Assessment.date <= school_year.end_date,
            )
            .all()
        )
        percentages = [p for a in assessments if (p := compute_grade(a, db)[0]) is not None]
        avg_percentage = round(sum(percentages) / len(percentages), 1) if percentages else None

        results.append(
            {
                "subject_name": subject.name,
                "activity_count": activity_count,
                "total_minutes": total_minutes,
                "assignment_count": len(assessments),
                "average_percentage": avg_percentage,
            }
        )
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


def report_card(school_year: SchoolYear, db: Session) -> list[dict]:
    enrollments = enrollments_in_year(school_year, db)
    titles = Counter(e.course_title for e in enrollments if e.course_title)
    results = []
    for enrollment in enrollments:
        subject = db.get(Subject, enrollment.subject_id)
        assessments = _assessments_for_year(enrollment, school_year, db)
        grades = [compute_grade(a, db) for a in assessments]
        percentages = [p for p, _ in grades if p is not None]
        letters = [letter for _, letter in grades if letter is not None]
        avg_percentage = round(sum(percentages) / len(percentages), 1) if percentages else None
        overall_letter = max(set(letters), key=letters.count) if letters else None

        course_name = enrollment.course_title or enrollment.name
        # Several curricula reported under one title are told apart by name.
        if titles[enrollment.course_title] > 1 and enrollment.name != course_name:
            course_name = f"{course_name}: {enrollment.name}"

        results.append(
            {
                "course_name": course_name,
                "subject_name": subject.name if subject else "",
                "average_percentage": avg_percentage,
                "overall_letter": overall_letter,
                "assignment_count": len(assessments),
            }
        )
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

    for assessment, subject in assessment_query.all():
        percentage, letter = compute_grade(assessment, db)
        score = None
        if percentage is not None:
            score = f"{percentage}% ({letter})" if letter else f"{percentage}%"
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
