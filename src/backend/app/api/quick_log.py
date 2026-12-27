import uuid
from datetime import date as date_type
from datetime import datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.enrollment import complete_from_activity
from app.api.school_day import get_or_create_school_day
from app.core.db import get_db
from app.curriculum.activity import default_enrollment
from app.curriculum.links import resolve_activity_link
from app.models import Enrollment, InstructionRecord
from app.schemas.instruction_record import InstructionRecordRead

router = APIRouter(prefix="/api/quick-log", tags=["quick-log"])

MAX_BULK_RANGE_DAYS = 366


def _log_one(
    student_id: uuid.UUID,
    subject_id: uuid.UUID,
    enrollment: Enrollment | None,
    date: date_type,
    activity_description: str | None,
    duration_minutes: int | None,
    completed: bool,
    notes: str | None,
    db: Session,
) -> InstructionRecord | None:
    """Shared by the single and bulk endpoints. Returns None (rather than raising)
    when no school year covers the date, so a bulk catch-up run over a wide range can
    skip those dates instead of aborting entirely.
    """
    school_day = get_or_create_school_day(student_id, date, db)
    if not school_day:
        return None

    record = InstructionRecord(
        school_day_id=school_day.id,
        subject_id=subject_id,
        enrollment_id=enrollment.id if enrollment else None,
        activity_description=activity_description,
        duration_minutes=duration_minutes,
        completed=completed,
        notes=notes,
    )
    db.add(record)
    return record


def _end_time(start: time | None, minutes: int | None) -> time | None:
    """When an activity of that length ends, if that is still the same day."""
    if start is None or not minutes:
        return None
    begun = datetime.combine(date_type.min, start)
    ended = begun + timedelta(minutes=minutes)
    return ended.time() if ended.date() == begun.date() else None


class QuickLogRequest(BaseModel):
    student_id: uuid.UUID
    # Taken from the curriculum when not given.
    subject_id: uuid.UUID | None = None
    # Optional: an activity logged against a subject alone counts toward no curriculum.
    enrollment_id: uuid.UUID | None = None
    lesson_number: int | None = None
    date: date_type
    activity_description: str | None = None
    duration_minutes: int | None = None
    # The end is worked out from the duration.
    start_time: time | None = None
    completed: bool = True
    notes: str | None = None


@router.post("", response_model=InstructionRecordRead, status_code=201)
def quick_log(payload: QuickLogRequest, db: Session = Depends(get_db)):
    """Log a subject in one call. This is the fast path the spec's daily-use success
    criterion (section 47) depends on — no separate "create the day first" step.
    """
    subject_id, enrollment = resolve_activity_link(
        payload.student_id,
        payload.subject_id,
        payload.enrollment_id,
        payload.lesson_number,
        db,
    )
    record = _log_one(
        payload.student_id,
        subject_id,
        enrollment,
        payload.date,
        payload.activity_description,
        payload.duration_minutes,
        payload.completed,
        payload.notes,
        db,
    )
    if record is None:
        raise HTTPException(
            422, "No school year covers this date for this student — create one first."
        )
    record.start_time = payload.start_time
    record.end_time = _end_time(payload.start_time, payload.duration_minutes)
    if payload.lesson_number is not None:
        record.lesson_number = payload.lesson_number
        if payload.completed:
            complete_from_activity(enrollment, payload.lesson_number, payload.date, db)
    db.commit()
    db.refresh(record)
    return record


class DefaultCurriculum(BaseModel):
    enrollment_id: uuid.UUID | None


@router.get("/default", response_model=DefaultCurriculum)
def default_curriculum(
    student_id: uuid.UUID, subject_id: uuid.UUID, db: Session = Depends(get_db)
):
    """The curriculum offered when logging a subject."""
    enrollment = default_enrollment(student_id, subject_id, db)
    return DefaultCurriculum(enrollment_id=enrollment.id if enrollment else None)


class BulkQuickLogRequest(BaseModel):
    student_id: uuid.UUID
    subject_id: uuid.UUID | None = None
    # A catch-up run links a curriculum but never a lesson.
    enrollment_id: uuid.UUID | None = None
    start_date: date_type
    end_date: date_type
    weekdays: list[int]
    """Python's date.weekday(): 0=Monday ... 6=Sunday."""
    activity_description: str | None = None
    duration_minutes: int | None = None
    completed: bool = True
    notes: str | None = None


class BulkQuickLogResult(BaseModel):
    created_count: int
    skipped_dates: list[date_type]


@router.post("/bulk", response_model=BulkQuickLogResult, status_code=201)
def bulk_quick_log(payload: BulkQuickLogRequest, db: Session = Depends(get_db)):
    """The "catch-up" tool: backfill the same activity across a whole date range in one
    call, for a family starting mid-year who needs to record everything already done.
    """
    if payload.end_date < payload.start_date:
        raise HTTPException(422, "end_date must be on or after start_date")
    if (payload.end_date - payload.start_date).days > MAX_BULK_RANGE_DAYS:
        raise HTTPException(422, f"Date range too large (max {MAX_BULK_RANGE_DAYS} days)")
    if not payload.weekdays:
        raise HTTPException(422, "Select at least one day of the week")

    subject_id, enrollment = resolve_activity_link(
        payload.student_id, payload.subject_id, payload.enrollment_id, None, db
    )
    created_count = 0
    skipped_dates: list[date_type] = []
    current = payload.start_date
    while current <= payload.end_date:
        if current.weekday() in payload.weekdays:
            record = _log_one(
                payload.student_id,
                subject_id,
                enrollment,
                current,
                payload.activity_description,
                payload.duration_minutes,
                payload.completed,
                payload.notes,
                db,
            )
            if record is None:
                skipped_dates.append(current)
            else:
                created_count += 1
        current += timedelta(days=1)

    db.commit()
    return BulkQuickLogResult(created_count=created_count, skipped_dates=skipped_dates)
