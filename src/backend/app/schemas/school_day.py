from __future__ import annotations

import uuid
from datetime import date

from pydantic import BaseModel, ConfigDict, model_validator

from app.models.school_day import SchoolDayStatus


class SchoolDayBase(BaseModel):
    school_year_id: uuid.UUID
    date: date
    status: SchoolDayStatus
    notes: str | None = None


class SchoolDayCreate(SchoolDayBase):
    pass


class SchoolDayUpdate(BaseModel):
    status: SchoolDayStatus | None = None
    notes: str | None = None


# A year and a day, which is as much as one request marks.
MAX_RANGE_DAYS = 366


class SchoolDayRange(BaseModel):
    """One status for every day from start to end."""

    student_id: uuid.UUID
    start: date
    end: date
    status: SchoolDayStatus

    @model_validator(mode="after")
    def _ordered(self) -> SchoolDayRange:
        if not 0 <= (self.end - self.start).days < MAX_RANGE_DAYS:
            raise ValueError(f"end must be on or after start, within {MAX_RANGE_DAYS} days")
        return self


class SchoolDayRangeResult(BaseModel):
    marked_count: int
    outside_count: int  # days that no school year covers, which are left alone


class SchoolDayRead(SchoolDayBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    student_id: uuid.UUID
    school_year_id: uuid.UUID | None  # empty once the school year has been deleted


class SchoolDaySummaryRead(SchoolDayRead):
    """SchoolDayRead plus the day's total logged instructional minutes and whether an
    assessment or completed lesson falls on this date — a calendar-view read model,
    not stored fields (attendance and these indicators stay computed, not duplicated).
    """

    total_minutes: int
    has_assessment: bool
    has_lesson_completed: bool
