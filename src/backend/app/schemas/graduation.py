from __future__ import annotations

import uuid

from pydantic import BaseModel, Field, field_validator


class CategoryFields(BaseModel):
    name: str = Field(max_length=100)
    credits: float = Field(ge=0.01, le=50)
    subject_ids: list[uuid.UUID] = []

    @field_validator("credits")
    @classmethod
    def _credits(cls, value: float) -> float:
        # Kept to two places, as they are stored.
        return round(value, 2)

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value


class CategoryCreate(CategoryFields):
    student_id: uuid.UUID


class PlanCourse(BaseModel):
    title: str
    year: str
    credit_earned: float


class PlanCategory(BaseModel):
    id: uuid.UUID
    name: str
    credits: float
    subject_ids: list[uuid.UUID]
    earned: float
    remaining: float
    courses: list[PlanCourse]
    # Curricula of these subjects under way. Their credit is not yet known.
    in_progress: list[str]


class PlanYear(BaseModel):
    name: str
    earned: float


class GraduationPlan(BaseModel):
    categories: list[PlanCategory]
    required: float
    earned: float  # counted toward a category, no more than each asks for
    years: list[PlanYear]
    # Credit earned in subjects no category holds.
    unplanned: list[PlanCourse]
