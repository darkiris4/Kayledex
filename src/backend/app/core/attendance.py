"""Which days count toward attendance and for how much, used by the dashboard, the
compliance evaluator and the reports so that every screen gives the same figure.

Time logged on an instructional or partial day counts in full. The family's setting only
says what a partial day adds to a number of days.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import PartialDayCount, SchoolDayStatus, Settings, Student

# The statuses of a day on which instruction took place.
ATTENDANCE_STATUSES = (SchoolDayStatus.instructional, SchoolDayStatus.partial)

_PARTIAL_DAY_VALUES = {
    PartialDayCount.full: 1.0,
    PartialDayCount.half: 0.5,
    PartialDayCount.none: 0.0,
}


def partial_day_count(student_id: uuid.UUID, db: Session) -> PartialDayCount:
    """The setting of the student's family; a full day where none has been saved."""
    return (
        db.scalar(
            select(Settings.partial_day_count)
            .join(Student, Student.family_id == Settings.family_id)
            .where(Student.id == student_id)
        )
        or PartialDayCount.full
    )


def school_days(statuses: Iterable[SchoolDayStatus], partial: PartialDayCount) -> int | float:
    """The number of school days among days of these statuses, one status for each day.
    A whole number is returned as an int."""
    total = 0.0
    for status in statuses:
        if status == SchoolDayStatus.partial:
            total += _PARTIAL_DAY_VALUES[partial]
        elif status in ATTENDANCE_STATUSES:
            total += 1
    return int(total) if total.is_integer() else total
