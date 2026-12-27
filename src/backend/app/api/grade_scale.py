import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models import AssessmentType, GradeCategoryWeight, GradeScale, GradeScaleBand
from app.schemas.grade_scale import (
    GradeCategoryWeightCreate,
    GradeScaleBandCreate,
    GradeScaleCreate,
    GradeScaleRead,
    GradeScaleUpdate,
)

router = APIRouter(prefix="/api/grade-scales", tags=["grade-scales"])


def _check_bands(bands: list[GradeScaleBandCreate]) -> None:
    cutoffs = [band.min_percentage for band in bands]
    if len({round(cutoff, 2) for cutoff in cutoffs}) != len(cutoffs):
        raise HTTPException(422, "Two letters cannot share a cutoff")
    if not cutoffs or min(cutoffs) != 0:
        raise HTTPException(422, "The lowest cutoff must be 0, so that every score has a letter")


def _check_weights(weights: list, weighted: bool) -> None:
    categories = [w.category for w in weights]
    if len(set(categories)) != len(categories):
        raise HTTPException(422, "A category is weighted twice")
    # Weights stored before categories were checked may name something else.
    if weighted and not set(categories) <= {kind.value for kind in AssessmentType}:
        raise HTTPException(422, "Give the weights by assignment type")
    if weighted and round(sum(round(float(w.weight_percent), 2) for w in weights), 2) != 100:
        raise HTTPException(422, "Category weights must add up to 100")


def _weight_rows(weights: list[GradeCategoryWeightCreate]) -> list[GradeCategoryWeight]:
    return [
        GradeCategoryWeight(category=w.category.value, weight_percent=w.weight_percent)
        for w in weights
    ]


@router.get("", response_model=list[GradeScaleRead])
def list_grade_scales(family_id: uuid.UUID | None = None, db: Session = Depends(get_db)):
    query = db.query(GradeScale)
    if family_id is not None:
        query = query.filter(GradeScale.family_id == family_id)
    return query.all()


@router.post("", response_model=GradeScaleRead, status_code=201)
def create_grade_scale(payload: GradeScaleCreate, db: Session = Depends(get_db)):
    _check_bands(payload.bands)
    _check_weights(payload.category_weights, payload.weighted)
    grade_scale = GradeScale(
        family_id=payload.family_id,
        name=payload.name,
        weighted=payload.weighted,
        passing_percentage=payload.passing_percentage,
        bands=[GradeScaleBand(**b.model_dump()) for b in payload.bands],
        category_weights=_weight_rows(payload.category_weights),
    )
    db.add(grade_scale)
    db.commit()
    db.refresh(grade_scale)
    return grade_scale


@router.get("/{grade_scale_id}", response_model=GradeScaleRead)
def get_grade_scale(grade_scale_id: uuid.UUID, db: Session = Depends(get_db)):
    grade_scale = db.get(GradeScale, grade_scale_id)
    if not grade_scale:
        raise HTTPException(404, "Grade scale not found")
    return grade_scale


@router.patch("/{grade_scale_id}", response_model=GradeScaleRead)
def update_grade_scale(
    grade_scale_id: uuid.UUID, payload: GradeScaleUpdate, db: Session = Depends(get_db)
):
    grade_scale = db.get(GradeScale, grade_scale_id)
    if not grade_scale:
        raise HTTPException(404, "Grade scale not found")
    if payload.bands is not None:
        _check_bands(payload.bands)
    weighted = grade_scale.weighted if payload.weighted is None else payload.weighted
    weights = payload.category_weights
    # Stored weights are only looked at again when they are about to be applied.
    if weights is not None or payload.weighted:
        _check_weights(grade_scale.category_weights if weights is None else weights, weighted)

    if payload.name is not None:
        grade_scale.name = payload.name
    grade_scale.weighted = weighted
    if payload.passing_percentage is not None:
        grade_scale.passing_percentage = payload.passing_percentage
    if payload.bands is not None:
        grade_scale.bands = [GradeScaleBand(**b.model_dump()) for b in payload.bands]
    if weights is not None:
        grade_scale.category_weights = _weight_rows(weights)
    db.commit()
    db.refresh(grade_scale)
    return grade_scale


@router.delete("/{grade_scale_id}", status_code=204)
def delete_grade_scale(grade_scale_id: uuid.UUID, db: Session = Depends(get_db)):
    grade_scale = db.get(GradeScale, grade_scale_id)
    if not grade_scale:
        raise HTTPException(404, "Grade scale not found")
    db.delete(grade_scale)
    db.commit()
