"""Official course records: what finalising a record freezes, the credit it proposes and
whether the work behind a finalised record has changed since."""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.grading import Grade, active_scale, grade_of, letter_for
from app.curriculum.enrollments import minutes_logged
from app.models import (
    Assessment,
    CourseRecord,
    CourseRecordVersion,
    EnrollmentStatus,
    GradeScale,
    SchoolYear,
    Subject,
)

DEFAULT_PASSING_PERCENTAGE = 60.0
# What the grade of a curriculum with no scored work reads unless one is typed.
COMPLETED = "Completed"
_NUMERIC_GRADE = re.compile(r"(\d{1,3}(?:\.\d{1,2})?)\s*%?")


@dataclass(frozen=True)
class Work:
    """What a record's curriculum shows now."""

    grade: Grade
    minutes: int
    completion_date: date
    fingerprint: str


def work_of(
    record: CourseRecord,
    db: Session,
    scale: GradeScale | None = None,
    ids: dict[str, str] | None = None,
) -> Work:
    """`ids` names assignments by other ids in the fingerprint, as an import does to
    compare with the installation a record came from."""
    enrollment = record.enrollment
    assignments = db.scalars(
        select(Assessment).where(Assessment.enrollment_id == enrollment.id)
    ).all()
    grade = grade_of(assignments, scale or active_scale(record.student_id, db))
    minutes = minutes_logged(enrollment.id, db)
    state = {
        "status": enrollment.status.value,
        "completed": str(enrollment.completed_date),
        "title": record.title,
        "grade_level": record.grade_level,
        "grade": [grade.percentage, grade.letter],
        "minutes": minutes,
        "assignments": sorted(
            [
                (ids or {}).get(str(a.id), str(a.id)),
                a.status.value,
                a.type.value,
                str(a.points_earned),
                str(a.points_possible),
            ]
            for a in assignments
        ),
        # Counted by status, so that putting lessons in another order changes nothing.
        "lessons": sorted(Counter(row.status.value for row in enrollment.progress).items()),
    }
    return Work(
        grade=grade,
        minutes=minutes,
        completion_date=enrollment.completed_date or record.completion_date,
        fingerprint=hashlib.sha256(json.dumps(state).encode()).hexdigest(),
    )


def changed_since_finalised(record: CourseRecord, work: Work) -> bool:
    return record.official is not None and record.official.fingerprint != work.fingerprint


def passing_percentage(scale: GradeScale | None) -> float:
    return DEFAULT_PASSING_PERCENTAGE if scale is None else float(scale.passing_percentage)


def typed_grade(text: str, scale: GradeScale | None) -> Grade:
    """A typed grade read against the scale: a percentage takes the scale's letter, and
    one of the scale's letters is recognised as that letter."""
    number = _NUMERIC_GRADE.fullmatch(text)
    if number and float(number.group(1)) <= 100:
        value = float(number.group(1))
        return Grade(value, letter_for(value, scale))
    for band in scale.bands if scale else []:
        if band.letter.casefold() == text.casefold():
            return Grade(None, band.letter)
    return Grade()


def passes(grade: Grade, scale: GradeScale | None) -> bool:
    """Whether full credit is proposed for the grade. A letter stands for the percentage
    it starts at, and a grade that names neither, such as "Completed", passes."""
    cutoff = passing_percentage(scale)
    if grade.percentage is not None:
        return grade.percentage >= cutoff
    band = next((b for b in scale.bands if b.letter == grade.letter), None) if scale else None
    return band is None or float(band.min_percentage) >= cutoff


class GradeNotAllowed(ValueError):
    """A grade was typed for a curriculum whose scored work already gives one."""


def finalise(
    record: CourseRecord,
    db: Session,
    credit: float | None,
    award: bool | None,
    grade_text: str | None,
    level: str | None = None,
    high_school_credit: bool = False,
) -> CourseRecordVersion:
    """Adds a version holding the record as it stands. Earlier versions are kept."""
    scale = active_scale(record.student_id, db)
    enrollment = record.enrollment
    record.completion_date = enrollment.completed_date or record.completion_date
    work = work_of(record, db, scale)
    if work.grade.percentage is not None:
        if grade_text:
            raise GradeNotAllowed("The grade comes from the scored assignments.")
        grade, text = work.grade, None
    else:
        text = grade_text or COMPLETED
        grade = typed_grade(text, scale)
    if award is None:
        award = passes(grade, scale)

    version = CourseRecordVersion(
        number=record.official.number + 1 if record.official else 1,
        finalised_at=datetime.now(timezone.utc),
        title=record.title,
        curriculum_name=enrollment.name,
        subject_name=db.get(Subject, record.subject_id).name,
        grade_level=record.grade_level,
        description=enrollment.description,
        completion_date=record.completion_date,
        grade_percentage=grade.percentage,
        grade_letter=grade.letter,
        grade_text=text,
        minutes_logged=work.minutes,
        credit=credit,
        credit_earned=None if credit is None else (credit if award else 0),
        bands=[
            {"letter": band.letter, "min_percentage": float(band.min_percentage)}
            for band in sorted(scale.bands, key=lambda b: -b.min_percentage)
        ]
        if scale
        else None,
        passing_percentage=passing_percentage(scale),
        level=level,
        high_school_credit=high_school_credit,
        fingerprint=work.fingerprint,
    )
    record.versions.append(version)
    return version


def can_finalise(record: CourseRecord) -> bool:
    return record.enrollment.status == EnrollmentStatus.completed


def year_of_record(day: date, student_id, db: Session) -> SchoolYear | None:
    """The school year a completion belongs to: the last one that had started."""
    return db.scalar(
        select(SchoolYear)
        .where(SchoolYear.student_id == student_id, SchoolYear.start_date <= day)
        .order_by(SchoolYear.start_date.desc())
        .limit(1)
    )
