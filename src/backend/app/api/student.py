import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.attachment import delete_attachments_for
from app.core.config import settings as app_config
from app.core.db import get_db
from app.models import (
    Assessment,
    AttachmentAssociationType,
    CourseRecord,
    Enrollment,
    InstructionRecord,
    SchoolDay,
    Student,
    SubjectNote,
)
from app.schemas.student import StudentCreate, StudentRead, StudentUpdate

router = APIRouter(prefix="/api/students", tags=["students"])

PHOTO_CONTENT_TYPE_EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/webp": ".webp",
}
MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024


@router.get("", response_model=list[StudentRead])
def list_students(family_id: uuid.UUID | None = None, db: Session = Depends(get_db)):
    query = db.query(Student)
    if family_id is not None:
        query = query.filter(Student.family_id == family_id)
    return query.all()


@router.post("", response_model=StudentRead, status_code=201)
def create_student(payload: StudentCreate, db: Session = Depends(get_db)):
    student = Student(**payload.model_dump())
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


@router.get("/{student_id}", response_model=StudentRead)
def get_student(student_id: uuid.UUID, db: Session = Depends(get_db)):
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(404, "Student not found")
    return student


@router.patch("/{student_id}", response_model=StudentRead)
def update_student(student_id: uuid.UUID, payload: StudentUpdate, db: Session = Depends(get_db)):
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(404, "Student not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(student, key, value)
    db.commit()
    db.refresh(student)
    return student


@router.delete("/{student_id}", status_code=204)
def delete_student(student_id: uuid.UUID, db: Session = Depends(get_db)):
    """Deletes the student and everything recorded for them. School years go through the
    ORM relationship; assessments, activities, school days and enrollments are not owned
    by one and are removed here, as are attachments, which have no foreign key at all.
    """
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(404, "Student not found")

    for assessment_id in db.scalars(
        select(Assessment.id).where(Assessment.student_id == student_id)
    ).all():
        delete_attachments_for(AttachmentAssociationType.assessment, assessment_id, db)
    db.query(Assessment).filter(Assessment.student_id == student_id).delete()

    day_ids = db.scalars(select(SchoolDay.id).where(SchoolDay.student_id == student_id)).all()
    for record_id in db.scalars(
        select(InstructionRecord.id).where(InstructionRecord.school_day_id.in_(day_ids))
    ).all():
        delete_attachments_for(AttachmentAssociationType.instruction_record, record_id, db)
    db.query(InstructionRecord).filter(InstructionRecord.school_day_id.in_(day_ids)).delete()
    db.query(SchoolDay).filter(SchoolDay.student_id == student_id).delete()

    db.query(CourseRecord).filter(CourseRecord.student_id == student_id).delete()
    for note_id in db.scalars(
        select(SubjectNote.id).where(SubjectNote.student_id == student_id)
    ).all():
        delete_attachments_for(AttachmentAssociationType.subject_note, note_id, db)
    db.query(SubjectNote).filter(SubjectNote.student_id == student_id).delete()
    for enrollment in db.scalars(select(Enrollment).where(Enrollment.student_id == student_id)).all():
        enrollment.predecessor_id = None
    db.flush()
    for enrollment in db.scalars(select(Enrollment).where(Enrollment.student_id == student_id)).all():
        db.delete(enrollment)
    db.flush()

    _delete_stored_photo(student)
    db.delete(student)
    db.commit()


def _delete_stored_photo(student: Student) -> None:
    if student.photo_path:
        (Path(app_config.attachments_dir) / student.photo_path).unlink(missing_ok=True)


@router.post("/{student_id}/photo", response_model=StudentRead)
async def upload_student_photo(
    student_id: uuid.UUID, file: UploadFile = File(...), db: Session = Depends(get_db)
):
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(404, "Student not found")

    ext = PHOTO_CONTENT_TYPE_EXTENSIONS.get(file.content_type or "")
    if ext is None:
        raise HTTPException(415, f"Unsupported file type: {file.content_type}")

    contents = await file.read()
    if len(contents) > MAX_PHOTO_SIZE_BYTES:
        raise HTTPException(413, "File too large (max 5 MB)")

    _delete_stored_photo(student)

    storage_dir = Path(app_config.attachments_dir)
    storage_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"student-photo-{uuid.uuid4()}{ext}"
    (storage_dir / stored_name).write_bytes(contents)

    student.photo_path = stored_name
    db.commit()
    db.refresh(student)
    return student


@router.get("/{student_id}/photo")
def get_student_photo(student_id: uuid.UUID, db: Session = Depends(get_db)):
    student = db.get(Student, student_id)
    if not student or not student.photo_path:
        raise HTTPException(404, "No photo set for this student")
    file_path = Path(app_config.attachments_dir) / student.photo_path
    if not file_path.is_file():
        raise HTTPException(410, "File no longer exists on disk")
    return FileResponse(file_path)


@router.delete("/{student_id}/photo", response_model=StudentRead)
def delete_student_photo(student_id: uuid.UUID, db: Session = Depends(get_db)):
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(404, "Student not found")
    _delete_stored_photo(student)
    student.photo_path = None
    db.commit()
    db.refresh(student)
    return student
