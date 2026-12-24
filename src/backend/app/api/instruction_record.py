import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.attachment import delete_attachments_for
from app.core.db import get_db
from app.curriculum.links import check_link
from app.models import AttachmentAssociationType, InstructionRecord, SchoolDay
from app.schemas.instruction_record import (
    InstructionRecordCreate,
    InstructionRecordRead,
    InstructionRecordUpdate,
)

router = APIRouter(prefix="/api/instruction-records", tags=["instruction-records"])


def _check_record_link(
    school_day_id: uuid.UUID,
    subject_id: uuid.UUID,
    enrollment_id: uuid.UUID | None,
    lesson_number: int | None,
    db: Session,
) -> None:
    school_day = db.get(SchoolDay, school_day_id)
    if not school_day:
        raise HTTPException(404, "School day not found")
    enrollment = check_link(enrollment_id, lesson_number, school_day.student_id, db)
    if enrollment and enrollment.subject_id != subject_id:
        raise HTTPException(422, "The curriculum belongs to a different subject")


@router.get("", response_model=list[InstructionRecordRead])
def list_instruction_records(
    school_day_id: uuid.UUID | None = None, db: Session = Depends(get_db)
):
    query = db.query(InstructionRecord)
    if school_day_id is not None:
        query = query.filter(InstructionRecord.school_day_id == school_day_id)
    return query.all()


@router.post("", response_model=InstructionRecordRead, status_code=201)
def create_instruction_record(payload: InstructionRecordCreate, db: Session = Depends(get_db)):
    _check_record_link(
        payload.school_day_id,
        payload.subject_id,
        payload.enrollment_id,
        payload.lesson_number,
        db,
    )
    record = InstructionRecord(**payload.model_dump())
    db.add(record)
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
    updates = payload.model_dump(exclude_unset=True)
    if updates.keys() & {"subject_id", "enrollment_id", "lesson_number"}:
        _check_record_link(
            record.school_day_id,
            updates.get("subject_id", record.subject_id),
            updates.get("enrollment_id", record.enrollment_id),
            updates.get("lesson_number", record.lesson_number),
            db,
        )
    for key, value in updates.items():
        setattr(record, key, value)
    db.commit()
    db.refresh(record)
    return record


@router.delete("/{record_id}", status_code=204)
def delete_instruction_record(record_id: uuid.UUID, db: Session = Depends(get_db)):
    record = db.get(InstructionRecord, record_id)
    if not record:
        raise HTTPException(404, "Instruction record not found")
    delete_attachments_for(AttachmentAssociationType.instruction_record, record_id, db)
    db.delete(record)
    db.commit()
