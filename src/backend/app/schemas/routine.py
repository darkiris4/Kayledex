from __future__ import annotations

import uuid
from datetime import date as date_type
from datetime import time

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models import SchoolDayStatus


def _days(value: list[int]) -> list[int]:
    if not value or any(day not in range(7) for day in value):
        raise ValueError("Choose at least one day of the week, 0 (Monday) to 6 (Sunday)")
    return sorted(set(value))


class RoutineItemFields(BaseModel):
    subject_id: uuid.UUID
    enrollment_id: uuid.UUID | None = None
    activity_description: str | None = Field(None, max_length=1000)
    duration_minutes: int | None = Field(None, gt=0, le=1440)
    start_time: time | None = None
    weekdays: list[int]

    _check_days = field_validator("weekdays")(_days)


class RoutineItemCreate(RoutineItemFields):
    student_id: uuid.UUID


class RoutineItemRead(RoutineItemFields):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    student_id: uuid.UUID
    position: int


class RoutineOrder(BaseModel):
    student_id: uuid.UUID
    item_ids: list[uuid.UUID]


class RoutineDayItem(BaseModel):
    item: RoutineItemRead
    subject_name: str
    # The curriculum a tap logs against, and its name.
    enrollment_id: uuid.UUID | None
    enrollment_name: str | None
    record_id: uuid.UUID | None  # the activity that covers the item
    skipped: bool


class RoutineDay(BaseModel):
    date: date_type
    status: SchoolDayStatus | None
    has_routine: bool  # on any day of the week
    day_off: bool
    items: list[RoutineDayItem]
    # The day "repeat yesterday" would copy, when it has something still to copy.
    repeat_from: date_type | None


class RoutineRepeat(BaseModel):
    student_id: uuid.UUID
    date: date_type


class RoutineRepeatResult(BaseModel):
    created_count: int
    source_date: date_type | None
