from __future__ import annotations

import uuid
from datetime import date as date_type
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.enrollment import CompletionSummary


def _trimmed(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("must not be blank")
    return value


class CourseRecordCreate(BaseModel):
    enrollment_id: uuid.UUID
    # Left out, the name suggested from the subject and grade level is used.
    title: str | None = Field(default=None, max_length=200)

    @field_validator("title")
    @classmethod
    def _title(cls, value: str | None) -> str | None:
        return None if value is None else _trimmed(value)


class CourseRecordUpdate(BaseModel):
    """Only the fields sent are changed. A blank or null transcript_year returns the
    record to the year it was completed in."""

    title: str | None = Field(default=None, max_length=200)
    transcript_year: str | None = Field(default=None, max_length=100)

    @field_validator("title")
    @classmethod
    def _title(cls, value: str | None) -> str | None:
        return None if value is None else _trimmed(value)

    @field_validator("transcript_year")
    @classmethod
    def _year(cls, value: str | None) -> str | None:
        return None if value is None else (value.strip() or None)


class GradeBand(BaseModel):
    letter: str
    min_percentage: float


class CourseRecordVersionRead(BaseModel):
    """A record as it was finalised."""

    model_config = ConfigDict(from_attributes=True)

    number: int
    finalised_at: datetime
    title: str
    curriculum_name: str
    subject_name: str
    grade_level: str | None
    completion_date: date_type
    grade_percentage: float | None
    grade_letter: str | None
    grade_text: str | None  # typed or "Completed", where no work was scored
    minutes_logged: int
    credit: float | None
    credit_earned: float | None
    bands: list[GradeBand] | None
    passing_percentage: float
    level: Literal["honors", "ap"] | None
    high_school_credit: bool


class FinaliseProposal(BaseModel):
    """What finalising would freeze now. Reading it changes nothing."""

    title: str
    completion_date: date_type
    grade_percentage: float | None  # empty when a grade can be typed
    grade_letter: str | None
    minutes_logged: int
    passing_percentage: float
    bands: list[GradeBand]
    previous: CourseRecordVersionRead | None
    # Left off the transcript unless marked as high school work.
    before_high_school: bool


class FinaliseRequest(BaseModel):
    credit: float | None = Field(default=None, ge=0.01, le=20)
    # Left out, full credit is given when the grade reaches the passing cutoff.
    award: bool | None = None
    grade: str | None = Field(default=None, max_length=20)
    level: Literal["honors", "ap"] | None = None
    high_school_credit: bool = False

    @field_validator("credit")
    @classmethod
    def _credit(cls, value: float | None) -> float | None:
        # Kept to two places, as it is stored.
        return None if value is None else round(value, 2)

    @field_validator("grade")
    @classmethod
    def _grade(cls, value: str | None) -> str | None:
        return None if value is None else (value.strip() or None)


class CourseRecordRead(BaseModel):
    id: uuid.UUID
    student_id: uuid.UUID
    enrollment_id: uuid.UUID
    subject_id: uuid.UUID
    title: str
    grade_level: str | None
    completion_date: date_type
    curriculum_name: str
    # Derived from the work behind the record.
    minutes_logged: int
    grade_percentage: float | None
    grade_letter: str | None
    # The official version in force, where the record has been finalised.
    official: CourseRecordVersionRead | None
    changed_since_finalised: bool
    can_finalise: bool
    transcript_year: str | None  # as chosen; empty follows the completion
    default_transcript_year: str


class UnrecordedEnrollment(BaseModel):
    """A finished curriculum that has no course record."""

    enrollment_id: uuid.UUID
    curriculum_name: str
    subject_id: uuid.UUID
    completion_date: date_type | None
    suggested_title: str


class SubjectNoteCreate(BaseModel):
    """A note under a curriculum, or under a subject of a student with none."""

    enrollment_id: uuid.UUID | None = None
    # Taken from the curriculum when it is given.
    student_id: uuid.UUID | None = None
    subject_id: uuid.UUID | None = None
    text: str = Field(max_length=2000)
    date: date_type | None = None  # today if not given

    @field_validator("text")
    @classmethod
    def _text(cls, value: str) -> str:
        return _trimmed(value)

    @model_validator(mode="after")
    def _owner(self) -> SubjectNoteCreate:
        if self.enrollment_id is None and (self.student_id is None or self.subject_id is None):
            raise ValueError("give a curriculum, or a student and a subject")
        return self


class SubjectNoteUpdate(BaseModel):
    """Only the fields sent are changed. A null enrollment_id removes the link."""

    text: str | None = Field(default=None, max_length=2000)
    date: date_type | None = None
    subject_id: uuid.UUID | None = None
    enrollment_id: uuid.UUID | None = None

    @field_validator("text")
    @classmethod
    def _text(cls, value: str | None) -> str | None:
        return None if value is None else _trimmed(value)


class SubjectNoteRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    student_id: uuid.UUID
    subject_id: uuid.UUID
    enrollment_id: uuid.UUID | None
    date: date_type
    text: str


class OutstandingLesson(BaseModel):
    number: int
    name: str


class NextCurriculum(BaseModel):
    curriculum_id: uuid.UUID
    name: str
    publisher: str | None
    grade_level: str | None


class CompletionReview(BaseModel):
    enrollment_id: uuid.UUID
    completed_date: date_type | None  # empty until the completion is confirmed
    evidence: CompletionSummary
    outstanding: list[OutstandingLesson]
    suggested_title: str
    course_record: CourseRecordRead | None
    notes: list[SubjectNoteRead]
    next_from_history: list[NextCurriculum]
    next_from_library: list[NextCurriculum]


class CompleteEnrollmentRequest(BaseModel):
    completed_date: date_type | None = None  # today if not given
