"""When a curriculum would be finished at the pace of recent weeks. Derived on every
read; nothing is stored, scheduled or moved.

The pace is the work done on school days divided by the number of those days, so that
holidays, sick days and vacations do not slow it. The school days still needed are turned
back into calendar time at the number of school days in a week that had any.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.attendance import ATTENDANCE_STATUSES
from app.curriculum.structure import DONE_STATUSES, progress_of
from app.models import (
    Enrollment,
    EnrollmentStatus,
    InstructionRecord,
    SchoolDay,
    TrackingMethod,
)

WINDOW_DAYS = 56
# Less than this says nothing about a pace.
MIN_SPAN_DAYS = 14
MIN_SCHOOL_DAYS = 5
MIN_DAYS_WITH_WORK = 3
# Work has to have been done within this many of the latest school days.
RECENT_SCHOOL_DAYS = 10
# A finish further off than this is not worth naming.
HORIZON_DAYS = 3 * 365


def project(
    today: date, school_days: Sequence[date], done: Mapping[date, float], remaining: float
) -> date | None:
    """The day the remaining work would be done, or nothing when recent work is too
    little to say. `done` is the amount of work by day, in the unit of `remaining`."""
    days = sorted(day for day in set(school_days) if day <= today)
    worked = sorted(day for day in days if done.get(day))
    if (
        remaining <= 0
        or len(days) < MIN_SCHOOL_DAYS
        or len(worked) < MIN_DAYS_WITH_WORK
        or (today - worked[0]).days < MIN_SPAN_DAYS
        or worked[-1] < days[-RECENT_SCHOOL_DAYS:][0]
    ):
        return None
    pace = sum(done[day] for day in worked) / len(days)
    weeks = {day.isocalendar()[:2] for day in days}
    per_week = len(days) / len(weeks)
    calendar_days = math.ceil(remaining / pace / per_week * 7)
    if calendar_days > HORIZON_DAYS:
        return None
    return today + timedelta(days=calendar_days)


def _minutes_by_day(enrollment: Enrollment, start: date, db: Session) -> dict[date, float]:
    rows = db.execute(
        select(SchoolDay.date, func.sum(InstructionRecord.duration_minutes))
        .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
        .where(InstructionRecord.enrollment_id == enrollment.id, SchoolDay.date >= start)
        .group_by(SchoolDay.date)
    ).all()
    return {day: float(minutes) for day, minutes in rows if minutes}


def projected_finish(
    enrollment: Enrollment, minutes: int, db: Session, today: date | None = None
) -> date | None:
    """The projected finish of an active curriculum with an end: its required lessons,
    or its goal of hours. `minutes` is all the time logged to it."""
    if enrollment.status != EnrollmentStatus.active:
        return None
    today = today or date.today()
    start = today - timedelta(days=WINDOW_DAYS - 1)
    if enrollment.started_date:
        start = max(start, enrollment.started_date)

    if enrollment.tracking == TrackingMethod.lessons:
        progress = progress_of(enrollment)
        remaining = progress.total - progress.completed
        done: dict[date, float] = {}
        for row in enrollment.progress:
            if row.status in DONE_STATUSES and row.completed_date:
                done[row.completed_date] = done.get(row.completed_date, 0) + 1
    elif enrollment.tracking == TrackingMethod.goal and enrollment.goal_hours:
        remaining = float(enrollment.goal_hours) * 60 - minutes
        done = _minutes_by_day(enrollment, start, db)
    else:
        return None

    school_days = db.scalars(
        select(SchoolDay.date).where(
            SchoolDay.student_id == enrollment.student_id,
            SchoolDay.date >= start,
            SchoolDay.date <= today,
            SchoolDay.status.in_(ATTENDANCE_STATUSES),
        )
    ).all()
    return project(today, school_days, done, remaining)
