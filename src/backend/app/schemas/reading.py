from __future__ import annotations

import uuid
from datetime import date

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ReadingFields(BaseModel):
    title: str = Field(max_length=300)
    author: str | None = Field(default=None, max_length=200)
    started_date: date | None = None
    finished_date: date | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("title")
    @classmethod
    def _title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value

    @field_validator("author", "notes")
    @classmethod
    def _optional(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @model_validator(mode="after")
    def _order(self) -> ReadingFields:
        if self.started_date and self.finished_date and self.finished_date < self.started_date:
            raise ValueError("the book has to be finished on or after the day it was started")
        return self


class ReadingCreate(ReadingFields):
    student_id: uuid.UUID


class ReadingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    student_id: uuid.UUID
    title: str
    author: str | None
    started_date: date | None
    finished_date: date | None
    notes: str | None
