import uuid
from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.enrollment import complete_from_activity
from app.api.school_day import get_or_create_school_day
from app.core.attachments import removing_attachment_files
from app.core.db import get_db
from app.curriculum.activity import linkable_records
from app.curriculum.links import resolve_activity_link
from app.models import Attachment, InstructionRecord, SchoolDay
from app.schemas.instruction_record import (
    InstructionRecordCreate,
    InstructionRecordRead,
    InstructionRecordUpdate,
    PastLinkRead,
    PastLinkRequest,
    PastLinkResult,
)

router = APIRouter(prefix="/api/instruction-records", tags=["instruction-records"])


# Fields that cannot be cleared: a null sent for one is ignored.
REQUIRED_FIELDS = {"subject_id", "completed"}


def _school_day(school_day_id: uuid.UUID, db: Session) -> SchoolDay:
    school_day = db.get(SchoolDay, school_day_id)
    if not school_day:
        raise HTTPException(404, "School day not found")
    return school_day


@router.get("", response_model=list[InstructionRecordRead])
def list_instruction_records(
    school_day_id: uuid.UUID | None = None, db: Session = Depends(get_db)
):
    query = db.query(InstructionRecord)
    if school_day_id is not None:
        query = query.filter(InstructionRecord.school_day_id == school_day_id)
    return query.all()


@router.get("/past-links", response_model=list[PastLinkRead])
def preview_past_links(student_id: uuid.UUID, db: Session = Depends(get_db)):
    """What linking past activities to curricula would do. Nothing is changed."""
    return [
        PastLinkRead(
            record_id=link.record.id,
            date=link.date,
            subject_id=link.record.subject_id,
            activity_description=link.record.activity_description,
            enrollment_id=link.enrollment.id,
            enrollment_name=link.enrollment.name,
        )
        for link in linkable_records(student_id, db)
    ]


@router.post("/past-links", response_model=PastLinkResult)
def apply_past_links(payload: PastLinkRequest, db: Session = Depends(get_db)):
    """Links the previewed activities that still qualify. No lesson is linked."""
    wanted = set(payload.record_ids)
    links = [
        link for link in linkable_records(payload.student_id, db) if link.record.id in wanted
    ]
    for link in links:
        link.record.enrollment_id = link.enrollment.id
    db.commit()
    return PastLinkResult(linked_count=len(links))


@router.post("", response_model=InstructionRecordRead, status_code=201)
def create_instruction_record(payload: InstructionRecordCreate, db: Session = Depends(get_db)):
    school_day = _school_day(payload.school_day_id, db)
    _, enrollment = resolve_activity_link(
        school_day.student_id,
        payload.subject_id,
        payload.enrollment_id,
        payload.lesson_number,
        db,
    )
    record = InstructionRecord(**payload.model_dump())
    db.add(record)
    if payload.lesson_number is not None and payload.completed:
        complete_from_activity(enrollment, payload.lesson_number, school_day.date, db)
    db.commit()
    db.refresh(record)
    return record


@router.get("/{record_id}", response_model=InstructionRecordRead)
def get_instruction_record(record_id: uuid.UUID, db: Session = Depends(get_db)):
    record = db.get(InstructionRecord, record_id)
    if not record:
        raise HTTPException(404, "Instruction record not found")
    return record


@router.patch("/{record_id}", response_model=InstructionRecordRead)
def update_instruction_record(
    record_id: uuid.UUID, payload: InstructionRecordUpdate, db: Session = Depends(get_db)
):
    record = db.get(InstructionRecord, record_id)
    if not record:
        raise HTTPException(404, "Instruction record not found")
    updates = {
        key: value
        for key, value in payload.model_dump(exclude_unset=True).items()
        if value is not None or key not in REQUIRED_FIELDS
    }
    move_to = updates.pop("date", None)
    old_link = (record.enrollment_id, record.lesson_number)
    # A lesson number means nothing under another curriculum.
    if updates.get("enrollment_id", old_link[0]) != old_link[0]:
        updates.setdefault("lesson_number", None)
    link = (
        updates.get("enrollment_id", record.enrollment_id),
        updates.get("lesson_number", record.lesson_number),
    )
    completed = updates.get("completed", record.completed)
    newly_done = completed and (link != old_link or not record.completed)

    if updates.keys() & {"subject_id", "enrollment_id", "lesson_number"}:
        school_day = _school_day(record.school_day_id, db)
        _, enrollment = resolve_activity_link(
            school_day.student_id, updates.get("subject_id", record.subject_id), *link, db
        )
    else:
        enrollment = record.enrollment
    if newly_done and link[1] is not None:
        complete_from_activity(enrollment, link[1], record.school_day.date, db)

    for key, value in updates.items():
        setattr(record, key, value)
    if move_to is not None:
        _move(record, move_to, db)
    db.commit()
    db.refresh(record)
    return record


def _move(record: InstructionRecord, to: date_type, db: Session) -> None:
    """Puts the activity on another of the student's days, adding the day if need be.
    Notes and attachments belong to the activity and go with it. The day it leaves keeps
    its status, as it does when an activity is removed."""
    old = record.school_day.date
    if to == old:
        return
    school_day = get_or_create_school_day(record.school_day.student_id, to, db)
    if school_day is None:
        raise HTTPException(422, "No school year covers that date")
    record.school_day = school_day

    # A lesson dated by this activity is redated with it.
    if record.completed and record.enrollment and record.lesson_number is not None:
        for progress in record.enrollment.progress:
            if progress.number == record.lesson_number and progress.completed_date == old:
                progress.completed_date = to


@router.delete("/{record_id}", status_code=204)
def delete_instruction_record(record_id: uuid.UUID, db: Session = Depends(get_db)):
    record = db.get(InstructionRecord, record_id)
    if not record:
        raise HTTPException(404, "Instruction record not found")
    with removing_attachment_files(db, Attachment.instruction_record_id == record_id):
        db.delete(record)
