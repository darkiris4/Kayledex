"""How logged activities relate to curricula: which curriculum one is logged against by
default, and which one a past activity can safely be linked to."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.curriculum.enrollments import in_use_interval
from app.models import (
    Assessment,
    Enrollment,
    EnrollmentStatus,
    InstructionRecord,
    LessonProgress,
    SchoolDay,
)


def _last_used(enrollment: Enrollment, db: Session) -> date | None:
    """The latest day with an activity, a done assignment or a completed lesson."""
    dates = [
        db.scalar(
            select(func.max(SchoolDay.date))
            .join(InstructionRecord, InstructionRecord.school_day_id == SchoolDay.id)
            .where(InstructionRecord.enrollment_id == enrollment.id)
        ),
        db.scalar(
            select(func.max(Assessment.date)).where(Assessment.enrollment_id == enrollment.id)
        ),
        db.scalar(
            select(func.max(LessonProgress.completed_date)).where(
                LessonProgress.enrollment_id == enrollment.id
            )
        ),
    ]
    return max((d for d in dates if d), default=None)


def default_enrollment(
    student_id: uuid.UUID, subject_id: uuid.UUID, db: Session
) -> Enrollment | None:
    """The active curriculum in the subject that was used most recently, or failing any
    use the most recently started one."""
    active = db.scalars(
        select(Enrollment)
        .where(
            Enrollment.student_id == student_id,
            Enrollment.subject_id == subject_id,
            Enrollment.status == EnrollmentStatus.active,
        )
        .order_by(Enrollment.created_at, Enrollment.id)
    ).all()
    return max(
        active,
        key=lambda e: (
            _last_used(e, db) or date.min,
            e.started_date or date.min,
            e.created_at,
        ),
        default=None,
    )


@dataclass
class PastLink:
    record: InstructionRecord
    date: date
    enrollment: Enrollment


def linkable_records(student_id: uuid.UUID, db: Session) -> list[PastLink]:
    """The student's activities without a curriculum, in subjects that had exactly one
    curriculum in use on the day of the activity."""
    today = date.today()
    intervals = [
        (enrollment, interval)
        for enrollment in db.scalars(
            select(Enrollment).where(Enrollment.student_id == student_id)
        )
        if (interval := in_use_interval(enrollment, today)) is not None
    ]
    rows = db.execute(
        select(InstructionRecord, SchoolDay.date)
        .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
        .where(SchoolDay.student_id == student_id, InstructionRecord.enrollment_id.is_(None))
        .order_by(SchoolDay.date, InstructionRecord.created_at)
    ).all()

    links = []
    for record, day in rows:
        in_use = [
            enrollment
            for enrollment, (start, end) in intervals
            if enrollment.subject_id == record.subject_id and start <= day <= end
        ]
        if len(in_use) == 1:
            links.append(PastLink(record, day, in_use[0]))
    return links
