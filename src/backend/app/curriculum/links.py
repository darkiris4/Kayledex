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
