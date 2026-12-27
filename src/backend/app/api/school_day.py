import uuid
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.attachments import removing_attachment_files
from app.core.db import get_db
from app.core.patch import changes_to
from app.curriculum.structure import DONE_STATUSES
from app.models import (
    Assessment,
    Attachment,
    Enrollment,
    InstructionRecord,
    LessonProgress,
    SchoolDay,
    SchoolDayStatus,
    SchoolYear,
    Student,
)
from app.schemas.school_day import (
    SchoolDayCreate,
    SchoolDayRange,
    SchoolDayRangeResult,
    SchoolDayRead,
    SchoolDaySummaryRead,
    SchoolDayUpdate,
)

router = APIRouter(prefix="/api/school-days", tags=["school-days"])


def get_or_create_school_day(student_id: uuid.UUID, date: date, db: Session) -> SchoolDay | None:
    """Shared by quick-log and assessment creation: a logged activity or assessment on
    a given date should count that day as a school day without a separate manual step.
    Returns None (rather than raising) when no school year covers the date, so a bulk
    catch-up run — or an assessment logged for an out-of-year date — can skip it
    instead of failing outright.
    """
    school_year = db.scalar(
        select(SchoolYear).where(
            SchoolYear.student_id == student_id,
            SchoolYear.start_date <= date,
            SchoolYear.end_date >= date,
        )
    )
    if not school_year:
        return None

    school_day = db.scalar(
        select(SchoolDay).where(SchoolDay.school_year_id == school_year.id, SchoolDay.date == date)
    )
    if not school_day:
        school_day = db.scalar(
            select(SchoolDay)
            .where(
                SchoolDay.student_id == student_id,
                SchoolDay.school_year_id.is_(None),
                SchoolDay.date == date,
            )
            .limit(1)
        )
        if school_day:
            school_day.school_year_id = school_year.id
        else:
            school_day = SchoolDay(
                student_id=student_id,
                school_year_id=school_year.id,
                date=date,
                status=SchoolDayStatus.instructional,
            )
            db.add(school_day)
        db.flush()
    return school_day


@router.get("", response_model=list[SchoolDayRead])
def list_school_days(
    school_year_id: uuid.UUID | None = None,
    start: date | None = None,
    end: date | None = None,
    db: Session = Depends(get_db),
):
    query = db.query(SchoolDay)
    if school_year_id is not None:
        query = query.filter(SchoolDay.school_year_id == school_year_id)
    if start is not None:
        query = query.filter(SchoolDay.date >= start)
    if end is not None:
        query = query.filter(SchoolDay.date <= end)
    return query.order_by(SchoolDay.date).all()


@router.get("/summary", response_model=list[SchoolDaySummaryRead])
def list_school_days_summary(
    school_year_id: uuid.UUID,
    start: date,
    end: date,
    db: Session = Depends(get_db),
):
    """Per-day totals for a calendar view — one query, not N+1 per cell."""
    rows = db.execute(
        select(SchoolDay, func.coalesce(func.sum(InstructionRecord.duration_minutes), 0))
        .outerjoin(InstructionRecord, InstructionRecord.school_day_id == SchoolDay.id)
        .where(
            SchoolDay.school_year_id == school_year_id,
            SchoolDay.date >= start,
            SchoolDay.date <= end,
        )
        .group_by(SchoolDay.id)
        .order_by(SchoolDay.date)
    ).all()

    school_year = db.get(SchoolYear, school_year_id)
    assessment_dates = (
        set(
            db.scalars(
                select(Assessment.date).where(
                    Assessment.student_id == school_year.student_id,
                    Assessment.date >= start,
                    Assessment.date <= end,
                )
            ).all()
        )
        if school_year
        else set()
    )

    lesson_completed_dates = (
        set(
            db.scalars(
                select(LessonProgress.completed_date)
                .join(Enrollment, LessonProgress.enrollment_id == Enrollment.id)
                .where(
                    Enrollment.student_id == school_year.student_id,
                    LessonProgress.status.in_(DONE_STATUSES),
                    LessonProgress.completed_date >= start,
                    LessonProgress.completed_date <= end,
                )
            ).all()
        )
        if school_year
        else set()
    )

    return [
        SchoolDaySummaryRead(
            id=school_day.id,
            student_id=school_day.student_id,
            school_year_id=school_day.school_year_id,
            date=school_day.date,
            status=school_day.status,
            notes=school_day.notes,
            total_minutes=total_minutes,
            has_assessment=school_day.date in assessment_dates,
            has_lesson_completed=school_day.date in lesson_completed_dates,
        )
        for school_day, total_minutes in rows
    ]


@router.put("/range", response_model=SchoolDayRangeResult)
def mark_range(payload: SchoolDayRange, db: Session = Depends(get_db)):
    """Gives a run of days one status, adding the days not yet recorded. Notes and
    activities on a day stay as they are. Either every day is marked or none is."""
    if db.get(Student, payload.student_id) is None:
        raise HTTPException(404, "Student not found")
    days = (payload.end - payload.start).days + 1
    marked = 0
    for offset in range(days):
        on = payload.start + timedelta(days=offset)
        school_day = get_or_create_school_day(payload.student_id, on, db)
        if school_day is not None:
            school_day.status = payload.status
            marked += 1
    db.commit()
    return SchoolDayRangeResult(marked_count=marked, outside_count=days - marked)


@router.post("", response_model=SchoolDayRead, status_code=201)
def create_school_day(payload: SchoolDayCreate, db: Session = Depends(get_db)):
    school_year = db.get(SchoolYear, payload.school_year_id)
    if not school_year:
        raise HTTPException(404, "School year not found")
    school_day = SchoolDay(student_id=school_year.student_id, **payload.model_dump())
    db.add(school_day)
    db.commit()
    db.refresh(school_day)
    return school_day


@router.get("/{school_day_id}", response_model=SchoolDayRead)
def get_school_day(school_day_id: uuid.UUID, db: Session = Depends(get_db)):
    school_day = db.get(SchoolDay, school_day_id)
    if not school_day:
        raise HTTPException(404, "School day not found")
    return school_day


@router.patch("/{school_day_id}", response_model=SchoolDayRead)
def update_school_day(
    school_day_id: uuid.UUID, payload: SchoolDayUpdate, db: Session = Depends(get_db)
):
    school_day = db.get(SchoolDay, school_day_id)
    if not school_day:
        raise HTTPException(404, "School day not found")
    for key, value in changes_to(school_day, payload).items():
        setattr(school_day, key, value)
    db.commit()
    db.refresh(school_day)
    return school_day


@router.delete("/{school_day_id}", status_code=204)
def delete_school_day(school_day_id: uuid.UUID, db: Session = Depends(get_db)):
    school_day = db.get(SchoolDay, school_day_id)
    if not school_day:
        raise HTTPException(404, "School day not found")
    records = select(InstructionRecord.id).where(InstructionRecord.school_day_id == school_day_id)
    with removing_attachment_files(db, Attachment.instruction_record_id.in_(records)):
        db.delete(school_day)
