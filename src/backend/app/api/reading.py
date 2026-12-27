import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models import ReadingLogEntry, Student
from app.schemas.reading import ReadingCreate, ReadingFields, ReadingRead

router = APIRouter(prefix="/api/reading-log", tags=["reading log"])


def _get(entry_id: uuid.UUID, db: Session) -> ReadingLogEntry:
    entry = db.get(ReadingLogEntry, entry_id)
    if not entry:
        raise HTTPException(404, "Book not found")
    return entry


@router.get("", response_model=list[ReadingRead])
def list_books(student_id: uuid.UUID, db: Session = Depends(get_db)):
    """Books being read first, then finished ones, the newest first."""
    return db.scalars(
        select(ReadingLogEntry)
        .where(ReadingLogEntry.student_id == student_id)
        .order_by(
            ReadingLogEntry.finished_date.desc().nulls_first(),
            ReadingLogEntry.started_date.desc().nulls_last(),
            ReadingLogEntry.title,
        )
    ).all()


@router.post("", response_model=ReadingRead, status_code=201)
def add_book(payload: ReadingCreate, db: Session = Depends(get_db)):
    if not db.get(Student, payload.student_id):
        raise HTTPException(404, "Student not found")
    entry = ReadingLogEntry(**payload.model_dump())
    db.add(entry)
    db.commit()
    return entry


@router.put("/{entry_id}", response_model=ReadingRead)
def update_book(entry_id: uuid.UUID, payload: ReadingFields, db: Session = Depends(get_db)):
    entry = _get(entry_id, db)
    for key, value in payload.model_dump().items():
        setattr(entry, key, value)
    db.commit()
    return entry


@router.delete("/{entry_id}", status_code=204)
def delete_book(entry_id: uuid.UUID, db: Session = Depends(get_db)):
    db.delete(_get(entry_id, db))
    db.commit()
