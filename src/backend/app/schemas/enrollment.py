from __future__ import annotations

import uuid
from datetime import date as date_type
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.curriculum import TrackingMethod
from app.models.enrollment import EnrollmentStatus, LessonStatus
from app.schemas.curriculum import MAX_LESSONS, LessonDefinition


class EnrollmentCreate(BaseModel):
    student_id: uuid.UUID
    curriculum_id: uuid.UUID
    status: EnrollmentStatus = EnrollmentStatus.active
    started_date: date_type | None = None
    # Lessons before this one are excused.
    start_at_lesson: int | None = Field(default=None, ge=1, le=MAX_LESSONS)
    predecessor_id: uuid.UUID | None = None


class EnrollmentUpdate(BaseModel):
    status: EnrollmentStatus | None = None
    status_date: date_type | None = None  # when the status changed; today if not given
    end_reason: str | None = Field(default=None, max_length=500)
    started_date: date_type | None = None
    completed_date: date_type | None = None
    target_date: date_type | None = None  # null removes it


class EnrollmentActivityRead(BaseModel):
    """An activity logged against the curriculum, with the date of its day."""

    id: uuid.UUID
    date: date_type
    lesson_number: int | None
    activity_description: str | None
    duration_minutes: int | None
    # Whether its time is part of the curriculum's total.
    counted: bool


class StatusEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    status: EnrollmentStatus
    date: date_type
    reason: str | None


class CompletionSummary(BaseModel):
    """The evidence about a curriculum, as shown when deciding whether it is complete."""

    lessons_total: int  # required lessons, without the excused ones
    lessons_completed: int  # completed or mastered
    lessons_mastered: int
    lessons_excused: int
    lessons_skipped: int
    lessons_outstanding: int
    scored_assignments: int
    grade_percentage: float | None
    grade_letter: str | None
    minutes_logged: int


class EnrollmentRead(BaseModel):
    id: uuid.UUID
    student_id: uuid.UUID
    curriculum_id: uuid.UUID
    subject_id: uuid.UUID
    name: str
    publisher: str | None
    grade_level: str | None
    description: str | None
    course_title: str | None
    tracking: TrackingMethod
    lesson_count: int | None
    goal_hours: float | None
    copied_at: datetime
    status: EnrollmentStatus
    started_date: date_type | None
    completed_date: date_type | None
    planned_end_date: date_type | None
    end_reason: str | None
    predecessor_id: uuid.UUID | None
    lessons_total: int  # required lessons, without the excused ones
    lessons_completed: int
    lessons_excused: int
    lessons_skipped: int
    completion_percentage: float
    next_lesson: int | None
    minutes_logged: int
    # Over all of the enrollment's done, scored assignments; empty without any.
    grade_percentage: float | None
    grade_letter: str | None
    status_history: list[StatusEventRead]
    # The credit of its official course record, and the hours that stand for it.
    credit: float | None
    credit_hours: float | None
    target_date: date_type | None
    pace_shown: bool  # the family has not turned pace off
    # When recent work would finish it; empty when there is too little to say.
    projected_date: date_type | None
    # Kept when a completion is confirmed in the completion review.
    completion_summary: CompletionSummary | None
    # Full progress has been reached and the review has not been dismissed since.
    review_due: bool


class EnrollmentLessonRead(LessonDefinition):
    """A lesson of the enrollment's copy, with the student's progress on it."""

    number: int
    name: str
    notes: str | None
    status: LessonStatus
    completed_date: date_type | None
    reason: str | None


class EnrollmentLessonCreate(LessonDefinition):
    notes: str | None = Field(default=None, max_length=2000)


class EnrollmentLessonUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    unit: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    estimated_minutes: int | None = Field(default=None, ge=0, le=100_000)
    notes: str | None = Field(default=None, max_length=2000)
    status: LessonStatus | None = None
    completed_date: date_type | None = None
    reason: str | None = Field(default=None, max_length=500)


class CompleteThroughRequest(BaseModel):
    number: int = Field(ge=1)
    # Left empty for work done before it was recorded, which marks no school day.
    completed_date: date_type | None = None


class LessonOrderRequest(BaseModel):
    # The current lesson numbers, listed in the order the lessons are to take.
    numbers: list[int]


class ExcuseRangeRequest(BaseModel):
    from_number: int = Field(ge=1)
    to_number: int = Field(ge=1)
    reason: str | None = Field(default=None, max_length=500)
