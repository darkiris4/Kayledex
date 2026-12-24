from __future__ import annotations

import uuid
from datetime import date as date_type

from pydantic import BaseModel, ConfigDict, Field

from app.models.assessment import AssessmentType, AssignmentStatus


class AssessmentCreate(BaseModel):
    student_id: uuid.UUID
    enrollment_id: uuid.UUID
    # Taken from the enrollment's curriculum when not given.
    subject_id: uuid.UUID | None = None
    lesson_number: int | None = None
    name: str = Field(min_length=1, max_length=200)
    # Done when a date or a score is given, and otherwise to do.
    status: AssignmentStatus | None = None
    date: date_type | None = None  # done work without one is dated today
    type: AssessmentType = AssessmentType.assignment
    points_earned: float | None = Field(default=None, ge=0, lt=1_000_000)
    points_possible: float | None = Field(default=None, ge=0, lt=1_000_000)
    weight: float | None = None
    notes: str | None = Field(default=None, max_length=2000)


class AssessmentUpdate(BaseModel):
    enrollment_id: uuid.UUID | None = None
    lesson_number: int | None = None
    name: str | None = Field(default=None, min_length=1, max_length=200)
    status: AssignmentStatus | None = None
    date: date_type | None = None
    type: AssessmentType | None = None
    points_earned: float | None = Field(default=None, ge=0, lt=1_000_000)
    points_possible: float | None = Field(default=None, ge=0, lt=1_000_000)
    weight: float | None = None
    notes: str | None = Field(default=None, max_length=2000)


class AssessmentRead(BaseModel):
    """percentage/letter_grade are computed at read time from points and whichever
    GradeScale is active for the family — never stored, so changing the scale changes
    every past assessment's displayed grade with no backfill (spec's own
    facts-vs-configuration principle, section 48)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    student_id: uuid.UUID
    subject_id: uuid.UUID
    enrollment_id: uuid.UUID
    lesson_number: int | None
    name: str
    status: AssignmentStatus
    date: date_type | None
    type: AssessmentType
    points_earned: float | None
    points_possible: float | None
    weight: float | None
    notes: str | None
    percentage: float | None
    letter_grade: str | None
