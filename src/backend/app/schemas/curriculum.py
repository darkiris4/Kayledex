from __future__ import annotations

import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.assessment import AssessmentType
from app.models.curriculum import TrackingMethod

MAX_LESSONS = 2000


class AssignmentTemplate(BaseModel):
    name: str = Field(min_length=1, max_length=200, pattern=r"^[^|]+$")
    type: AssessmentType = AssessmentType.assignment
    points_possible: float | None = Field(default=None, ge=0, lt=1_000_000)


class LessonDefinition(BaseModel):
    """One lesson of a detailed curriculum. Without a number it takes the one after the
    lesson before it; without a name it is called by its number."""

    model_config = ConfigDict(from_attributes=True)

    number: int | None = Field(default=None, ge=1, le=100_000)
    # Sent back with an edited list, it tells a moved or renamed lesson from a new one.
    key: uuid.UUID | None = None
    name: str | None = Field(default=None, max_length=200)
    unit: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    estimated_minutes: int | None = Field(default=None, ge=0, le=100_000)
    assignment_templates: list[AssignmentTemplate] | None = None


class CurriculumCreate(BaseModel):
    family_id: uuid.UUID
    subject_id: uuid.UUID
    name: str = Field(min_length=1, max_length=200)
    publisher: str | None = Field(default=None, max_length=200)
    grade_level: str | None = Field(default=None, max_length=50)
    description: str | None = Field(default=None, max_length=1000)
    tracking: TrackingMethod = TrackingMethod.lessons
    lesson_count: int | None = Field(default=None, ge=0, le=MAX_LESSONS)
    goal_hours: float | None = Field(default=None, gt=0, lt=100_000)
    lessons: list[LessonDefinition] | None = Field(default=None, max_length=MAX_LESSONS)


class CurriculumUpdate(BaseModel):
    subject_id: uuid.UUID | None = None
    name: str | None = Field(default=None, min_length=1, max_length=200)
    publisher: str | None = Field(default=None, max_length=200)
    grade_level: str | None = Field(default=None, max_length=50)
    description: str | None = Field(default=None, max_length=1000)
    tracking: TrackingMethod | None = None
    lesson_count: int | None = Field(default=None, ge=0, le=MAX_LESSONS)
    goal_hours: float | None = Field(default=None, gt=0, lt=100_000)
    lessons: list[LessonDefinition] | None = Field(default=None, max_length=MAX_LESSONS)
    archived: bool | None = None


class CurriculumRead(BaseModel):
    id: uuid.UUID
    family_id: uuid.UUID
    subject_id: uuid.UUID
    name: str
    publisher: str | None
    grade_level: str | None
    description: str | None
    tracking: TrackingMethod
    lesson_count: int | None
    goal_hours: float | None
    archived: bool
    lessons_total: int
    in_use: bool
    lessons: list[LessonDefinition]


class AffectedEnrollment(BaseModel):
    id: uuid.UUID
    student_id: uuid.UUID
    student_name: str


class CurriculumUpdateResult(CurriculumRead):
    # Active enrollments whose copy now differs from an edited structure.
    out_of_date_enrollments: list[AffectedEnrollment]


class CurriculumDeleteResult(BaseModel):
    archived: bool  # False when the entry was removed


class ApplyRequest(BaseModel):
    enrollment_ids: list[uuid.UUID]


class LessonListRequest(BaseModel):
    text: str = Field(max_length=1_000_000)
