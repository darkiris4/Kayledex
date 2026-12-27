from __future__ import annotations

import uuid
from datetime import date as date_type
from datetime import time

from pydantic import BaseModel, ConfigDict


class InstructionRecordBase(BaseModel):
    school_day_id: uuid.UUID
    subject_id: uuid.UUID
    enrollment_id: uuid.UUID | None = None
    lesson_number: int | None = None
    activity_description: str | None = None
    duration_minutes: int | None = None
    start_time: time | None = None
    end_time: time | None = None
    completed: bool = True
    notes: str | None = None


class InstructionRecordCreate(InstructionRecordBase):
    pass


class InstructionRecordUpdate(BaseModel):
    subject_id: uuid.UUID | None = None
    enrollment_id: uuid.UUID | None = None
    lesson_number: int | None = None
    activity_description: str | None = None
    duration_minutes: int | None = None
    start_time: time | None = None
    end_time: time | None = None
    completed: bool | None = None
    notes: str | None = None
    # Moves the activity to this day.
    date: date_type | None = None


class InstructionRecordRead(InstructionRecordBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID


class PastLinkRead(BaseModel):
    """A past activity and the curriculum it would be linked to."""

    record_id: uuid.UUID
    date: date_type
    subject_id: uuid.UUID
    activity_description: str | None
    enrollment_id: uuid.UUID
    enrollment_name: str


class PastLinkRequest(BaseModel):
    student_id: uuid.UUID
    record_ids: list[uuid.UUID]


class PastLinkResult(BaseModel):
    linked_count: int
