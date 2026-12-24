"""Checks on the enrollment and lesson that an assessment or activity points at."""

from __future__ import annotations

import uuid

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.curriculum.structure import lesson_numbers
from app.models import Enrollment


def check_link(
    enrollment_id: uuid.UUID | None,
    lesson_number: int | None,
    student_id: uuid.UUID,
    db: Session,
) -> Enrollment | None:
    if enrollment_id is None:
        if lesson_number is not None:
            raise HTTPException(422, "A lesson needs the enrollment it belongs to")
        return None
    enrollment = db.get(Enrollment, enrollment_id)
    if not enrollment or enrollment.student_id != student_id:
        raise HTTPException(422, "The enrollment does not belong to this student")
    if lesson_number is not None and lesson_number not in lesson_numbers(enrollment):
        raise HTTPException(422, "The curriculum has no lesson with that number")
    return enrollment


def resolve_activity_link(
    student_id: uuid.UUID,
    subject_id: uuid.UUID | None,
    enrollment_id: uuid.UUID | None,
    lesson_number: int | None,
    db: Session,
) -> tuple[uuid.UUID, Enrollment | None]:
    """The subject and enrollment of an activity. A curriculum implies the subject, and
    one given alongside it has to agree."""
    enrollment = check_link(enrollment_id, lesson_number, student_id, db)
    if enrollment is None:
        if subject_id is None:
            raise HTTPException(422, "Give a subject or a curriculum")
        return subject_id, None
    if subject_id is not None and subject_id != enrollment.subject_id:
        raise HTTPException(422, "The curriculum belongs to a different subject")
    return enrollment.subject_id, enrollment
