import uuid
from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.attachment import delete_attachments_for
from app.api.school_day import get_or_create_school_day
from app.core.db import get_db
from app.core.grading import active_scale, score_of
from app.curriculum.links import check_link
from app.models import Assessment, AssignmentStatus, AttachmentAssociationType, GradeScale
from app.schemas.assessment import AssessmentCreate, AssessmentRead, AssessmentUpdate

router = APIRouter(prefix="/api/assessments", tags=["assessments"])


# Fields that may be cleared by sending null; a null for any other is ignored.
NULLABLE_FIELDS = {"lesson_number", "date", "points_earned", "points_possible", "notes"}


def to_read(assessment: Assessment, scale: GradeScale | None) -> AssessmentRead:
    score = score_of(assessment, scale)
    stored = {
        field: getattr(assessment, field)
        for field in AssessmentRead.model_fields
        if field not in ("percentage", "letter_grade")
    }
    return AssessmentRead(**stored, percentage=score.percentage, letter_grade=score.letter)


def _read(assessment: Assessment, db: Session) -> AssessmentRead:
    return to_read(assessment, active_scale(assessment.student_id, db))


def _check_status(
    status: AssignmentStatus, date: date_type | None, points_earned: float | None
) -> None:
    if status == AssignmentStatus.done:
        return
    if date is not None:
        raise HTTPException(422, "Work still to do has no date yet")
    if points_earned is not None:
        raise HTTPException(422, "Work with a score is done; clear the score to mark it to do")


@router.get("", response_model=list[AssessmentRead])
def list_assessments(
    student_id: uuid.UUID | None = None,
    subject_id: uuid.UUID | None = None,
    enrollment_id: uuid.UUID | None = None,
    status: AssignmentStatus | None = None,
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
    if status is not None:
        query = query.filter(Assessment.status == status)
    if date is not None:
        query = query.filter(Assessment.date == date)
    # Work to do has no date and comes first, oldest first; then done work, newest first.
    ordered = query.order_by(Assessment.date.desc().nulls_first(), Assessment.created_at)
    assignments = ordered.all()
    scales = {
        student: active_scale(student, db) for student in {a.student_id for a in assignments}
    }
    return [to_read(a, scales[a.student_id]) for a in assignments]


@router.post("", response_model=AssessmentRead, status_code=201)
def create_assessment(payload: AssessmentCreate, db: Session = Depends(get_db)):
    data = payload.model_dump()
    enrollment = check_link(payload.enrollment_id, payload.lesson_number, payload.student_id, db)
    if payload.subject_id and payload.subject_id != enrollment.subject_id:
        raise HTTPException(422, "The curriculum belongs to a different subject")
    data["subject_id"] = enrollment.subject_id

    status = payload.status
    if status is None:
        scored = payload.date is not None or payload.points_earned is not None
        status = AssignmentStatus.done if scored else AssignmentStatus.todo
    _check_status(status, payload.date, payload.points_earned)
    data["status"] = status
    if status == AssignmentStatus.done:
        data["date"] = payload.date or date_type.today()
        # A completed assignment is evidence the day happened, so it counts as a school
        # day on its own — same as logging any other activity. Silently skipped if the
        # date falls outside any school year, matching quick-log's own behavior.
        get_or_create_school_day(payload.student_id, data["date"], db)

    assessment = Assessment(**data)
    db.add(assessment)
    db.commit()
    db.refresh(assessment)
    return _read(assessment, db)


@router.get("/{assessment_id}", response_model=AssessmentRead)
def get_assessment(assessment_id: uuid.UUID, db: Session = Depends(get_db)):
    assessment = db.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(404, "Assignment not found")
    return _read(assessment, db)


@router.patch("/{assessment_id}", response_model=AssessmentRead)
def update_assessment(
    assessment_id: uuid.UUID, payload: AssessmentUpdate, db: Session = Depends(get_db)
):
    assessment = db.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(404, "Assignment not found")
    updates = {
        key: value
        for key, value in payload.model_dump(exclude_unset=True).items()
        if value is not None or key in NULLABLE_FIELDS
    }
    # A lesson number means nothing under another curriculum.
    if updates.get("enrollment_id", assessment.enrollment_id) != assessment.enrollment_id:
        updates.setdefault("lesson_number", None)
    if updates.keys() & {"enrollment_id", "lesson_number"}:
        enrollment = check_link(
            updates.get("enrollment_id", assessment.enrollment_id),
            updates.get("lesson_number", assessment.lesson_number),
            assessment.student_id,
            db,
        )
        updates["subject_id"] = enrollment.subject_id

    status = updates.get("status")
    if status is None:
        # Dating or scoring work marks it done.
        done = updates.get("date") is not None or updates.get("points_earned") is not None
        status = AssignmentStatus.done if done else assessment.status
    points = updates.get("points_earned", assessment.points_earned)
    _check_status(status, updates.get("date"), points)
    if status == AssignmentStatus.done:
        on = updates.get("date") or assessment.date or date_type.today()
        updates["date"] = on
        if on != assessment.date:
            get_or_create_school_day(assessment.student_id, on, db)
    else:
        updates["date"] = None
    updates["status"] = status

    for key, value in updates.items():
        setattr(assessment, key, value)
    db.commit()
    db.refresh(assessment)
    return _read(assessment, db)


@router.delete("/{assessment_id}", status_code=204)
def delete_assessment(assessment_id: uuid.UUID, db: Session = Depends(get_db)):
    assessment = db.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(404, "Assignment not found")
    delete_attachments_for(AttachmentAssociationType.assessment, assessment_id, db)
    db.delete(assessment)
    db.commit()
