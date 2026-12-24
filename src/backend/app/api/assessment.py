import uuid
from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.attachment import delete_attachments_for
from app.api.school_day import get_or_create_school_day
from app.core.db import get_db
from app.core.grading import compute_grade
from app.curriculum.links import check_link
from app.models import Assessment, AttachmentAssociationType
from app.schemas.assessment import AssessmentCreate, AssessmentRead, AssessmentUpdate

router = APIRouter(prefix="/api/assessments", tags=["assessments"])


def _to_read(assessment: Assessment, db: Session) -> AssessmentRead:
    percentage, letter_grade = compute_grade(assessment, db)
    return AssessmentRead(
        id=assessment.id,
        student_id=assessment.student_id,
        subject_id=assessment.subject_id,
        enrollment_id=assessment.enrollment_id,
        lesson_number=assessment.lesson_number,
        name=assessment.name,
        date=assessment.date,
        type=assessment.type,
        points_earned=assessment.points_earned,
        points_possible=assessment.points_possible,
        weight=assessment.weight,
        notes=assessment.notes,
        percentage=percentage,
        letter_grade=letter_grade,
    )


@router.get("", response_model=list[AssessmentRead])
def list_assessments(
    student_id: uuid.UUID | None = None,
    subject_id: uuid.UUID | None = None,
    enrollment_id: uuid.UUID | None = None,
    date: date_type | None = None,
    db: Session = Depends(get_db),
):
    query = db.query(Assessment)
    if student_id is not None:
        query = query.filter(Assessment.student_id == student_id)
    if subject_id is not None:
        query = query.filter(Assessment.subject_id == subject_id)
    if enrollment_id is not None:
        query = query.filter(Assessment.enrollment_id == enrollment_id)
    if date is not None:
        query = query.filter(Assessment.date == date)
    return [_to_read(a, db) for a in query.order_by(Assessment.date.desc()).all()]


@router.post("", response_model=AssessmentRead, status_code=201)
def create_assessment(payload: AssessmentCreate, db: Session = Depends(get_db)):
    data = payload.model_dump()
    enrollment = check_link(payload.enrollment_id, payload.lesson_number, payload.student_id, db)
    if enrollment:
        if payload.subject_id and payload.subject_id != enrollment.subject_id:
            raise HTTPException(422, "The curriculum belongs to a different subject")
        data["subject_id"] = enrollment.subject_id
    elif not payload.subject_id:
        raise HTTPException(422, "Give a subject or an enrollment")

    # A completed assessment is evidence the day happened, so it counts as a school
    # day on its own — same as logging any other activity. Silently skipped if the
    # date falls outside any school year, matching quick-log's own behavior.
    get_or_create_school_day(payload.student_id, payload.date, db)
    assessment = Assessment(**data)
    db.add(assessment)
    db.commit()
    db.refresh(assessment)
    return _to_read(assessment, db)


@router.get("/{assessment_id}", response_model=AssessmentRead)
def get_assessment(assessment_id: uuid.UUID, db: Session = Depends(get_db)):
    assessment = db.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(404, "Assessment not found")
    return _to_read(assessment, db)


@router.patch("/{assessment_id}", response_model=AssessmentRead)
def update_assessment(
    assessment_id: uuid.UUID, payload: AssessmentUpdate, db: Session = Depends(get_db)
):
    assessment = db.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(404, "Assessment not found")
    updates = payload.model_dump(exclude_unset=True)
    if updates.keys() & {"enrollment_id", "lesson_number"}:
        enrollment = check_link(
            updates.get("enrollment_id", assessment.enrollment_id),
            updates.get("lesson_number", assessment.lesson_number),
            assessment.student_id,
            db,
        )
        if enrollment:
            updates["subject_id"] = enrollment.subject_id
    for key, value in updates.items():
        setattr(assessment, key, value)
    db.commit()
    db.refresh(assessment)
    return _to_read(assessment, db)


@router.delete("/{assessment_id}", status_code=204)
def delete_assessment(assessment_id: uuid.UUID, db: Session = Depends(get_db)):
    assessment = db.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(404, "Assessment not found")
    delete_attachments_for(AttachmentAssociationType.assessment, assessment_id, db)
    db.delete(assessment)
    db.commit()
