"""The daily routine: its items, one day's view of it, skipping, and repeating the
previous school day. Logging an item goes through quick log like any other activity."""

from __future__ import annotations

import uuid
from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.api.school_day import get_or_create_school_day
from app.core.db import get_db
from app.curriculum.activity import default_enrollment
from app.curriculum.links import resolve_activity_link
from app.curriculum.routine import (
    DAYS_OFF,
    activities_to_repeat,
    in_order,
    match_logged,
    records_on,
)
from app.models import (
    EnrollmentStatus,
    InstructionRecord,
    RoutineItem,
    RoutineSkip,
    SchoolDay,
    Student,
    Subject,
)
from app.schemas.routine import (
    RoutineDay,
    RoutineDayItem,
    RoutineItemCreate,
    RoutineItemFields,
    RoutineItemRead,
    RoutineOrder,
    RoutineRepeat,
    RoutineRepeatResult,
)

router = APIRouter(prefix="/api/routine", tags=["routine"])


def _student(student_id: uuid.UUID, db: Session) -> Student:
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(404, "Student not found")
    return student


def _item(item_id: uuid.UUID, db: Session) -> RoutineItem:
    item = db.get(RoutineItem, item_id)
    if not item:
        raise HTTPException(404, "Routine item not found")
    return item


def _items(student_id: uuid.UUID, db: Session) -> list[RoutineItem]:
    return list(
        db.scalars(
            select(RoutineItem)
            .where(RoutineItem.student_id == student_id)
            .order_by(RoutineItem.position, RoutineItem.created_at)
        )
    )


def _check(payload: RoutineItemFields, student: Student, db: Session) -> None:
    subject = db.get(Subject, payload.subject_id)
    if not subject or subject.family_id != student.family_id:
        raise HTTPException(422, "The subject does not belong to this student's family")
    resolve_activity_link(student.id, payload.subject_id, payload.enrollment_id, None, db)


@router.get("/items", response_model=list[RoutineItemRead])
def list_items(student_id: uuid.UUID, db: Session = Depends(get_db)):
    return _items(student_id, db)


@router.post("/items", response_model=RoutineItemRead, status_code=201)
def create_item(payload: RoutineItemCreate, db: Session = Depends(get_db)):
    _check(payload, _student(payload.student_id, db), db)
    last = db.scalar(
        select(func.max(RoutineItem.position)).where(
            RoutineItem.student_id == payload.student_id
        )
    )
    item = RoutineItem(**payload.model_dump(), position=0 if last is None else last + 1)
    db.add(item)
    db.commit()
    return item


@router.put("/items/{item_id}", response_model=RoutineItemRead)
def update_item(item_id: uuid.UUID, payload: RoutineItemFields, db: Session = Depends(get_db)):
    item = _item(item_id, db)
    _check(payload, _student(item.student_id, db), db)
    for key, value in payload.model_dump().items():
        setattr(item, key, value)
    db.commit()
    return item


@router.delete("/items/{item_id}", status_code=204)
def delete_item(item_id: uuid.UUID, db: Session = Depends(get_db)):
    db.delete(_item(item_id, db))
    db.commit()


@router.put("/order", response_model=list[RoutineItemRead])
def reorder(payload: RoutineOrder, db: Session = Depends(get_db)):
    items = {item.id: item for item in _items(payload.student_id, db)}
    if len(payload.item_ids) != len(items) or set(payload.item_ids) != set(items):
        raise HTTPException(422, "Give each of the student's routine items once")
    for position, item_id in enumerate(payload.item_ids):
        items[item_id].position = position
    db.commit()
    return _items(payload.student_id, db)


def _curriculum(item: RoutineItem, db: Session):
    """The named curriculum while it is active, else the one used most recently."""
    named = item.enrollment
    if named is not None and named.status == EnrollmentStatus.active:
        return named
    return default_enrollment(item.student_id, item.subject_id, db)


@router.get("/day", response_model=RoutineDay)
def get_day(student_id: uuid.UUID, date: date_type, db: Session = Depends(get_db)):
    _student(student_id, db)
    items = _items(student_id, db)
    status = db.scalar(
        select(SchoolDay.status).where(
            SchoolDay.student_id == student_id, SchoolDay.date == date
        )
    )
    day_off = status in DAYS_OFF
    due = [] if day_off else in_order([i for i in items if date.weekday() in i.weekdays])
    logged = match_logged(due, records_on(student_id, date, db))
    skipped = set(
        db.scalars(
            select(RoutineSkip.routine_item_id).where(
                RoutineSkip.date == date, RoutineSkip.routine_item_id.in_([i.id for i in due])
            )
        )
    )
    entries = []
    for item in due:
        enrollment = _curriculum(item, db)
        record = logged.get(item.id)
        entries.append(
            RoutineDayItem(
                item=RoutineItemRead.model_validate(item),
                subject_name=item.subject.name,
                enrollment_id=enrollment.id if enrollment else None,
                enrollment_name=enrollment.name if enrollment else None,
                record_id=record.id if record else None,
                skipped=record is None and item.id in skipped,
            )
        )
    source, missing = (None, []) if day_off else activities_to_repeat(student_id, date, db)
    return RoutineDay(
        date=date,
        status=status,
        has_routine=bool(items),
        day_off=day_off,
        items=entries,
        repeat_from=source if missing else None,
    )


@router.put("/items/{item_id}/skips/{date}", status_code=204)
def skip(item_id: uuid.UUID, date: date_type, db: Session = Depends(get_db)):
    _item(item_id, db)
    existing = select(RoutineSkip.id).where(
        RoutineSkip.routine_item_id == item_id, RoutineSkip.date == date
    )
    if not db.scalar(existing):
        db.add(RoutineSkip(routine_item_id=item_id, date=date))
        db.commit()


@router.delete("/items/{item_id}/skips/{date}", status_code=204)
def unskip(item_id: uuid.UUID, date: date_type, db: Session = Depends(get_db)):
    db.execute(
        delete(RoutineSkip).where(
            RoutineSkip.routine_item_id == item_id, RoutineSkip.date == date
        )
    )
    db.commit()


@router.post("/repeat", response_model=RoutineRepeatResult, status_code=201)
def repeat_previous_day(payload: RoutineRepeat, db: Session = Depends(get_db)):
    """Copies the previous school day's activities that the day does not have yet. Notes,
    attachments and lessons belong to the day they were recorded on and stay there."""
    _student(payload.student_id, db)
    source, missing = activities_to_repeat(payload.student_id, payload.date, db)
    if missing:
        day = get_or_create_school_day(payload.student_id, payload.date, db)
        if not day:
            raise HTTPException(
                422, "No school year covers this date for this student — create one first."
            )
        for record, enrollment_id in missing:
            db.add(
                InstructionRecord(
                    school_day_id=day.id,
                    subject_id=record.subject_id,
                    enrollment_id=enrollment_id,
                    activity_description=record.activity_description,
                    duration_minutes=record.duration_minutes,
                    start_time=record.start_time,
                    end_time=record.end_time,
                    completed=record.completed,
                )
            )
        db.commit()
    return RoutineRepeatResult(created_count=len(missing), source_date=source)
