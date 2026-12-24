from __future__ import annotations

import uuid
from datetime import date as date_type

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
    title: str = Field(max_length=200)

    @field_validator("title")
    @classmethod
    def _title(cls, value: str) -> str:
        return _trimmed(value)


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
