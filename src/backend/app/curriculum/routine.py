"""A student's routine on one day: the items due, which of them have been logged, and
copying the previous school day's activities."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.attendance import ATTENDANCE_STATUSES
from app.models import (
    EnrollmentStatus,
    InstructionRecord,
    RoutineItem,
    SchoolDay,
    SchoolDayStatus,
)

# A day marked as one of these has no routine.
DAYS_OFF = (SchoolDayStatus.sick, SchoolDayStatus.holiday, SchoolDayStatus.vacation)


def in_order(items: list[RoutineItem]) -> list[RoutineItem]:
    """A day's items as an agenda: those with a start time by time, then the rest as
    arranged."""
    return sorted(items, key=lambda i: (i.start_time is None, i.start_time or 0, i.position))


def match_logged(
    items: list[RoutineItem], records: list[InstructionRecord]
) -> dict[uuid.UUID, InstructionRecord]:
    """The activity that covers each item. An activity covers one item of its subject:
    the one naming its curriculum, else the one at its start time, else the first still
    open. Activities are matched however they were logged."""
    matched: dict[uuid.UUID, InstructionRecord] = {}
    used: set[uuid.UUID] = set()

    def take(applies: Callable[[RoutineItem, InstructionRecord], bool]) -> None:
        for item in items:
            if item.id in matched:
                continue
            for record in records:
                if (
                    record.id not in used
                    and record.subject_id == item.subject_id
                    and applies(item, record)
                ):
                    matched[item.id] = record
                    used.add(record.id)
                    break

    def same_time(item: RoutineItem, record: InstructionRecord) -> bool:
        return item.start_time is not None and record.start_time == item.start_time

    def same_curriculum(item: RoutineItem, record: InstructionRecord) -> bool:
        return item.enrollment_id is not None and record.enrollment_id == item.enrollment_id

    take(lambda i, r: same_curriculum(i, r) and same_time(i, r))
    take(same_curriculum)
    take(same_time)

    # A different curriculum of the subject does not stand in for a named one while it
    # is active. After that, a tap logs another, which has to count.
    def open_to_any(item: RoutineItem) -> bool:
        return item.enrollment is None or item.enrollment.status != EnrollmentStatus.active

    take(lambda i, r: open_to_any(i) or r.enrollment_id is None)
    return matched


def records_on(student_id: uuid.UUID, day: date, db: Session) -> list[InstructionRecord]:
    return list(
        db.scalars(
            select(InstructionRecord)
            .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
            .where(SchoolDay.student_id == student_id, SchoolDay.date == day)
            .order_by(InstructionRecord.created_at, InstructionRecord.id)
        )
    )


def previous_school_day(student_id: uuid.UUID, before: date, db: Session) -> date | None:
    """The latest earlier day that counts toward attendance and has an activity."""
    return db.scalar(
        select(SchoolDay.date)
        .join(InstructionRecord, InstructionRecord.school_day_id == SchoolDay.id)
        .where(
            SchoolDay.student_id == student_id,
            SchoolDay.date < before,
            SchoolDay.status.in_(ATTENDANCE_STATUSES),
        )
        .order_by(SchoolDay.date.desc())
        .limit(1)
    )


def _key(record: InstructionRecord, enrollment_id: uuid.UUID | None) -> tuple:
    return (record.subject_id, enrollment_id, record.activity_description)


def _still_active(record: InstructionRecord) -> uuid.UUID | None:
    enrollment = record.enrollment
    if enrollment is None or enrollment.status != EnrollmentStatus.active:
        return None
    return enrollment.id


def activities_to_repeat(
    student_id: uuid.UUID, day: date, db: Session
) -> tuple[date | None, list[tuple[InstructionRecord, uuid.UUID | None]]]:
    """The previous school day and those of its activities not yet logged on the given
    day, each with the curriculum a copy keeps: its own if that is still active."""
    source = previous_school_day(student_id, day, db)
    if source is None:
        return None, []
    present = [_key(r, r.enrollment_id) for r in records_on(student_id, day, db)]
    missing = []
    for record in records_on(student_id, source, db):
        enrollment_id = _still_active(record)
        key = _key(record, enrollment_id)
        if key in present:
            present.remove(key)
        else:
            missing.append((record, enrollment_id))
    return source, missing
