import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models import Family, ReportingPeriod, Student
from app.schemas.reporting_period import (
    ReportingPeriodCreate,
    ReportingPeriodFields,
    ReportingPeriodRead,
)

router = APIRouter(prefix="/api/reporting-periods", tags=["reporting periods"])


def _get(period_id: uuid.UUID, db: Session) -> ReportingPeriod:
    period = db.get(ReportingPeriod, period_id)
    if not period:
        raise HTTPException(404, "Reporting period not found")
    return period


def _check_student(student_id: uuid.UUID | None, family_id: uuid.UUID, db: Session) -> None:
    if student_id is None:
        return
    student = db.get(Student, student_id)
    if not student or student.family_id != family_id:
        raise HTTPException(404, "Student not found")


@router.get("", response_model=list[ReportingPeriodRead])
def list_periods(family_id: uuid.UUID, db: Session = Depends(get_db)):
    return db.scalars(
        select(ReportingPeriod)
        .where(ReportingPeriod.family_id == family_id)
        .order_by(ReportingPeriod.start_date.desc(), ReportingPeriod.name)
    ).all()


@router.post("", response_model=ReportingPeriodRead, status_code=201)
def create_period(payload: ReportingPeriodCreate, db: Session = Depends(get_db)):
    if not db.get(Family, payload.family_id):
        raise HTTPException(404, "Family not found")
    _check_student(payload.student_id, payload.family_id, db)
    period = ReportingPeriod(**payload.model_dump())
    db.add(period)
    db.commit()
    return period


@router.put("/{period_id}", response_model=ReportingPeriodRead)
def update_period(
    period_id: uuid.UUID, payload: ReportingPeriodFields, db: Session = Depends(get_db)
):
    period = _get(period_id, db)
    _check_student(payload.student_id, period.family_id, db)
    for key, value in payload.model_dump().items():
        setattr(period, key, value)
    db.commit()
    return period


@router.delete("/{period_id}", status_code=204)
def delete_period(period_id: uuid.UUID, db: Session = Depends(get_db)):
    """Removes the range only; the work dated in it stays."""
    db.delete(_get(period_id, db))
    db.commit()
