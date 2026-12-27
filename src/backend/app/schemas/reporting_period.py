from __future__ import annotations

import uuid
from datetime import date

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ReportingPeriodFields(BaseModel):
    name: str = Field(max_length=100)
    start_date: date
    end_date: date
    # Left empty, the period applies to every student.
    student_id: uuid.UUID | None = None

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value

    @model_validator(mode="after")
    def _order(self) -> ReportingPeriodFields:
        if self.end_date < self.start_date:
            raise ValueError("the period has to end on or after the day it starts")
        return self


class ReportingPeriodCreate(ReportingPeriodFields):
    family_id: uuid.UUID


class ReportingPeriodRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    family_id: uuid.UUID
    student_id: uuid.UUID | None
    name: str
    start_date: date
    end_date: date
