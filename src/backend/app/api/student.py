import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.archive import archived_of, remove_files
from app.core.attachments import removing_attachment_files
from app.core.config import settings as app_config
from app.core.db import get_db
from app.core.patch import changes_to
from app.models import (
    Assessment,
    Attachment,
    CourseRecord,
    Enrollment,
    GraduationCategory,
    InstructionRecord,
    ReportingPeriod,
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
    for key, value in changes_to(student, payload).items():
        setattr(student, key, value)
    db.commit()
    db.refresh(student)
    return student


@router.delete("/{student_id}", status_code=204)
def delete_student(student_id: uuid.UUID, db: Session = Depends(get_db)):
    """Deletes the student and everything recorded for them. School years go through the
    ORM relationship; assessments, activities, school days and enrollments are not owned
    by one and are removed here. Attachment rows go with their owners.
    """
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(404, "Student not found")

    day_ids = select(SchoolDay.id).where(SchoolDay.student_id == student_id)
    archived = archived_of(student_id, db)
    archived_files = [report.storage_path for report in archived]
    with removing_attachment_files(
        db,
        Attachment.assessment_id.in_(
            select(Assessment.id).where(Assessment.student_id == student_id)
        ),
        Attachment.instruction_record_id.in_(
            select(InstructionRecord.id).where(InstructionRecord.school_day_id.in_(day_ids))
        ),
        Attachment.subject_note_id.in_(
            select(SubjectNote.id).where(SubjectNote.student_id == student_id)
        ),
    ):
        db.query(Assessment).filter(Assessment.student_id == student_id).delete()
        db.query(InstructionRecord).filter(InstructionRecord.school_day_id.in_(day_ids)).delete(
            synchronize_session=False
        )
        db.query(SchoolDay).filter(SchoolDay.student_id == student_id).delete()
        for report in archived:
            db.delete(report)
        # Their finalised versions go with them.
        db.query(CourseRecord).filter(CourseRecord.student_id == student_id).delete()
        db.query(SubjectNote).filter(SubjectNote.student_id == student_id).delete()
        # The subjects of each category go with it.
        db.query(GraduationCategory).filter(GraduationCategory.student_id == student_id).delete()
        db.query(ReportingPeriod).filter(ReportingPeriod.student_id == student_id).delete()
        enrollments = db.scalars(
            select(Enrollment).where(Enrollment.student_id == student_id)
        ).all()
        for enrollment in enrollments:
            enrollment.predecessor_id = None
        db.flush()
        for enrollment in enrollments:
            db.delete(enrollment)
        db.flush()

        _delete_stored_photo(student)
        db.delete(student)
    remove_files(archived_files)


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
