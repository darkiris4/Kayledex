"""The completion review of an enrollment, the course records made from it and the
subject notes."""

import uuid
from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.enrollment import complete
from app.core.attachments import removing_attachment_files
from app.core.db import get_db
from app.core.grading import active_scale
from app.curriculum import official
from app.reports.transcript import before_high_school, default_year
from app.curriculum.completion import (
    evidence,
    lesson_state,
    next_curricula,
    outstanding_numbers,
    suggested_course_title,
)
from app.curriculum.structure import default_lesson_name
from app.models import (
    Assessment,
    Attachment,
    CourseRecord,
    Curriculum,
    Enrollment,
    EnrollmentStatus,
    Student,
    Subject,
    SubjectNote,
)
from app.schemas.course_record import (
    CompleteEnrollmentRequest,
    CompletionReview,
    CourseRecordCreate,
    CourseRecordRead,
    CourseRecordUpdate,
    CourseRecordVersionRead,
    FinaliseProposal,
    FinaliseRequest,
    NextCurriculum,
    OutstandingLesson,
    SubjectNoteCreate,
    SubjectNoteRead,
    SubjectNoteUpdate,
    UnrecordedEnrollment,
)

router = APIRouter(prefix="/api", tags=["course records"])


def _enrollment(enrollment_id: uuid.UUID, db: Session) -> Enrollment:
    enrollment = db.get(Enrollment, enrollment_id)
    if not enrollment:
        raise HTTPException(404, "Enrollment not found")
    return enrollment


def _record(record_id: uuid.UUID, db: Session) -> CourseRecord:
    record = db.get(CourseRecord, record_id)
    if not record:
        raise HTTPException(404, "Course record not found")
    return record


def _note(note_id: uuid.UUID, db: Session) -> SubjectNote:
    note = db.get(SubjectNote, note_id)
    if not note:
        raise HTTPException(404, "Note not found")
    return note


def _version_read(version) -> CourseRecordVersionRead | None:
    return CourseRecordVersionRead.model_validate(version) if version else None


def _record_read(record: CourseRecord, db: Session) -> CourseRecordRead:
    work = official.work_of(record, db)
    return CourseRecordRead(
        **{
            field: getattr(record, field)
            for field in (
                "id",
                "student_id",
                "enrollment_id",
                "subject_id",
                "title",
                "grade_level",
                "completion_date",
            )
        },
        curriculum_name=record.enrollment.name,
        minutes_logged=work.minutes,
        grade_percentage=work.grade.percentage,
        grade_letter=work.grade.letter,
        official=_version_read(record.official),
        changed_since_finalised=official.changed_since_finalised(record, work),
        can_finalise=official.can_finalise(record),
        transcript_year=record.transcript_year,
        default_transcript_year=default_year(record, db),
    )


def _next(curriculum: Curriculum) -> NextCurriculum:
    return NextCurriculum(
        curriculum_id=curriculum.id,
        name=curriculum.name,
        publisher=curriculum.publisher,
        grade_level=curriculum.grade_level,
    )


def _review(enrollment: Enrollment, db: Session) -> CompletionReview:
    names = {lesson.number: lesson.name for lesson in enrollment.lessons}
    record = db.scalar(select(CourseRecord).where(CourseRecord.enrollment_id == enrollment.id))
    notes = db.scalars(
        select(SubjectNote)
        .where(SubjectNote.enrollment_id == enrollment.id)
        .order_by(SubjectNote.date, SubjectNote.created_at)
    ).all()
    history, library = next_curricula(enrollment, db)
    completed = enrollment.status == EnrollmentStatus.completed
    return CompletionReview(
        enrollment_id=enrollment.id,
        completed_date=enrollment.completed_date if completed else None,
        evidence=evidence(enrollment, db),
        outstanding=[
            OutstandingLesson(number=n, name=names.get(n) or default_lesson_name(n))
            for n in outstanding_numbers(enrollment)
        ],
        suggested_title=suggested_course_title(enrollment, db),
        course_record=_record_read(record, db) if record else None,
        notes=[SubjectNoteRead.model_validate(n) for n in notes],
        next_from_history=[_next(c) for c in history],
        next_from_library=[_next(c) for c in library],
    )


@router.get("/enrollments/{enrollment_id}/review", response_model=CompletionReview)
def get_review(enrollment_id: uuid.UUID, db: Session = Depends(get_db)):
    """Everything the completion review shows. Reading it changes nothing."""
    return _review(_enrollment(enrollment_id, db), db)


@router.post("/enrollments/{enrollment_id}/review/complete", response_model=CompletionReview)
def confirm_completion(
    enrollment_id: uuid.UUID, payload: CompleteEnrollmentRequest, db: Session = Depends(get_db)
):
    enrollment = _enrollment(enrollment_id, db)
    complete(enrollment, payload.completed_date, db)
    db.commit()
    return _review(enrollment, db)


@router.post("/enrollments/{enrollment_id}/review/dismiss", status_code=204)
def dismiss_review(enrollment_id: uuid.UUID, db: Session = Depends(get_db)):
    """Keeps the review from opening by itself until the lessons change."""
    enrollment = _enrollment(enrollment_id, db)
    enrollment.review_dismissed = lesson_state(enrollment)
    db.commit()


@router.get("/course-records", response_model=list[CourseRecordRead])
def list_course_records(student_id: uuid.UUID, db: Session = Depends(get_db)):
    records = db.scalars(
        select(CourseRecord)
        .where(CourseRecord.student_id == student_id)
        .order_by(CourseRecord.completion_date.desc(), CourseRecord.title)
    ).all()
    return [_record_read(r, db) for r in records]


@router.get("/course-records/unrecorded", response_model=list[UnrecordedEnrollment])
def list_unrecorded(student_id: uuid.UUID, db: Session = Depends(get_db)):
    enrollments = db.scalars(
        select(Enrollment)
        .where(
            Enrollment.student_id == student_id,
            Enrollment.status == EnrollmentStatus.completed,
            Enrollment.id.not_in(select(CourseRecord.enrollment_id)),
        )
        .order_by(Enrollment.completed_date.desc().nulls_last(), Enrollment.name)
    ).all()
    return [
        UnrecordedEnrollment(
            enrollment_id=e.id,
            curriculum_name=e.name,
            subject_id=e.subject_id,
            completion_date=e.completed_date,
            suggested_title=suggested_course_title(e, db),
        )
        for e in enrollments
    ]


@router.post("/course-records", response_model=CourseRecordRead, status_code=201)
def create_course_record(payload: CourseRecordCreate, db: Session = Depends(get_db)):
    enrollment = _enrollment(payload.enrollment_id, db)
    if enrollment.status != EnrollmentStatus.completed:
        raise HTTPException(409, "Mark the curriculum complete before recording a course.")
    if db.scalar(select(CourseRecord.id).where(CourseRecord.enrollment_id == enrollment.id)):
        raise HTTPException(409, "A course is already recorded for this curriculum.")
    last_change = enrollment.status_history[-1].date if enrollment.status_history else None
    record = CourseRecord(
        student_id=enrollment.student_id,
        enrollment=enrollment,
        subject_id=enrollment.subject_id,
        title=payload.title or suggested_course_title(enrollment, db),
        grade_level=enrollment.grade_level,
        completion_date=enrollment.completed_date or last_change or date_type.today(),
    )
    db.add(record)
    db.commit()
    return _record_read(record, db)


@router.patch("/course-records/{record_id}", response_model=CourseRecordRead)
def update_course_record(
    record_id: uuid.UUID, payload: CourseRecordUpdate, db: Session = Depends(get_db)
):
    record = _record(record_id, db)
    record.title = payload.title or record.title
    if "transcript_year" in payload.model_fields_set:
        record.transcript_year = payload.transcript_year
    db.commit()
    return _record_read(record, db)


def _require_finishable(record: CourseRecord) -> None:
    if not official.can_finalise(record):
        raise HTTPException(409, "Mark the curriculum complete before finalising its record.")


@router.get("/course-records/{record_id}/finalise", response_model=FinaliseProposal)
def propose_finalise(record_id: uuid.UUID, db: Session = Depends(get_db)):
    record = _record(record_id, db)
    _require_finishable(record)
    scale = active_scale(record.student_id, db)
    work = official.work_of(record, db, scale)
    return FinaliseProposal(
        title=record.title,
        completion_date=work.completion_date,
        grade_percentage=work.grade.percentage,
        grade_letter=work.grade.letter,
        minutes_logged=work.minutes,
        passing_percentage=official.passing_percentage(scale),
        bands=[
            {"letter": band.letter, "min_percentage": float(band.min_percentage)}
            for band in (scale.bands if scale else [])
        ],
        previous=_version_read(record.official),
        before_high_school=before_high_school(record.grade_level),
    )


@router.post(
    "/course-records/{record_id}/finalise", response_model=CourseRecordRead, status_code=201
)
def finalise_course_record(
    record_id: uuid.UUID, payload: FinaliseRequest, db: Session = Depends(get_db)
):
    record = _record(record_id, db)
    _require_finishable(record)
    try:
        official.finalise(
            record,
            db,
            payload.credit,
            payload.award,
            payload.grade,
            payload.level,
            payload.high_school_credit,
        )
    except official.GradeNotAllowed as error:
        raise HTTPException(422, str(error)) from error
    db.commit()
    return _record_read(record, db)


@router.get(
    "/course-records/{record_id}/versions", response_model=list[CourseRecordVersionRead]
)
def list_versions(record_id: uuid.UUID, db: Session = Depends(get_db)):
    """Every finalised version, the one in force first."""
    return [_version_read(v) for v in reversed(_record(record_id, db).versions)]


@router.delete("/course-records/{record_id}", status_code=204)
def delete_course_record(record_id: uuid.UUID, db: Session = Depends(get_db)):
    """Removes the record and its finalised versions; the curriculum, its work and any
    archived report stay."""
    db.delete(_record(record_id, db))
    db.commit()


@router.get("/subject-notes", response_model=list[SubjectNoteRead])
def list_subject_notes(student_id: uuid.UUID, db: Session = Depends(get_db)):
    return db.scalars(
        select(SubjectNote)
        .where(SubjectNote.student_id == student_id)
        .order_by(SubjectNote.date.desc(), SubjectNote.created_at.desc())
    ).all()


def _check_subject(student_id: uuid.UUID, subject_id: uuid.UUID, db: Session) -> None:
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(404, "Student not found")
    subject = db.get(Subject, subject_id)
    if not subject or subject.family_id != student.family_id:
        raise HTTPException(404, "Subject not found")


def _check_link(
    enrollment: Enrollment, student_id: uuid.UUID, subject_id: uuid.UUID
) -> None:
    if enrollment.student_id != student_id:
        raise HTTPException(422, "The curriculum belongs to a different student")
    if enrollment.subject_id != subject_id:
        raise HTTPException(422, "The curriculum belongs to a different subject")


@router.post("/subject-notes", response_model=SubjectNoteRead, status_code=201)
def create_subject_note(payload: SubjectNoteCreate, db: Session = Depends(get_db)):
    student_id, subject_id = payload.student_id, payload.subject_id
    if payload.enrollment_id:
        enrollment = _enrollment(payload.enrollment_id, db)
        student_id = student_id or enrollment.student_id
        subject_id = subject_id or enrollment.subject_id
        _check_link(enrollment, student_id, subject_id)
    else:
        _check_subject(student_id, subject_id, db)
    note = SubjectNote(
        student_id=student_id,
        subject_id=subject_id,
        enrollment_id=payload.enrollment_id,
        date=payload.date or date_type.today(),
        text=payload.text,
    )
    db.add(note)
    db.commit()
    return note


@router.patch("/subject-notes/{note_id}", response_model=SubjectNoteRead)
def update_subject_note(
    note_id: uuid.UUID, payload: SubjectNoteUpdate, db: Session = Depends(get_db)
):
    note = _note(note_id, db)
    subject_id = payload.subject_id or note.subject_id
    if subject_id != note.subject_id:
        _check_subject(note.student_id, subject_id, db)
    if "enrollment_id" in payload.model_fields_set:
        enrollment_id = payload.enrollment_id
    else:
        # A curriculum of the previous subject does not follow the note to another.
        enrollment_id = note.enrollment_id if subject_id == note.subject_id else None
    relinked = enrollment_id != note.enrollment_id or subject_id != note.subject_id
    if enrollment_id and relinked:
        _check_link(_enrollment(enrollment_id, db), note.student_id, subject_id)
    note.subject_id = subject_id
    note.enrollment_id = enrollment_id
    note.text = payload.text or note.text
    note.date = payload.date or note.date
    db.commit()
    return note


@router.delete("/subject-notes/{note_id}", status_code=204)
def delete_subject_note(note_id: uuid.UUID, db: Session = Depends(get_db)):
    note = _note(note_id, db)
    with removing_attachment_files(db, Attachment.subject_note_id == note.id):
        db.delete(note)
