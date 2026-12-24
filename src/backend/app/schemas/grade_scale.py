from __future__ import annotations

import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.assessment import AssessmentType


class GradeScaleBandBase(BaseModel):
    letter: str
    min_percentage: float  # the lowest percentage that earns the letter


class GradeScaleBandCreate(GradeScaleBandBase):
    letter: str = Field(min_length=1, max_length=5)
    min_percentage: float = Field(ge=0, le=100)


class GradeScaleBandRead(GradeScaleBandBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID


class GradeCategoryWeightBase(BaseModel):
    category: str
    weight_percent: float


class GradeCategoryWeightCreate(GradeCategoryWeightBase):
    category: AssessmentType
    weight_percent: float = Field(ge=0, le=100)


class GradeCategoryWeightRead(GradeCategoryWeightBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID


class GradeScaleBase(BaseModel):
    family_id: uuid.UUID
    name: str
    weighted: bool = False


class GradeScaleCreate(GradeScaleBase):
    bands: list[GradeScaleBandCreate] = []
    category_weights: list[GradeCategoryWeightCreate] = []


class GradeScaleUpdate(BaseModel):
    name: str | None = None
    weighted: bool | None = None
    # Omitted (None) leaves bands/category_weights untouched; an explicit list (including an
    # empty one) fully replaces them, since a partial per-band PATCH has no sane merge semantics
    # (bands aren't individually identified by the client).
    bands: list[GradeScaleBandCreate] | None = None
    category_weights: list[GradeCategoryWeightCreate] | None = None


class GradeScaleRead(GradeScaleBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    bands: list[GradeScaleBandRead]
    category_weights: list[GradeCategoryWeightRead]
