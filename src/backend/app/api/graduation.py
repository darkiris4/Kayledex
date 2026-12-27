"""A student's graduation plan: credits by subject, filled by official course records.
It is separate from the state requirements, which hold regulatory data."""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models import Enrollment, EnrollmentStatus, GraduationCategory, Student, Subject
from app.reports.transcript import default_year, official_records
from app.schemas.graduation import (
    CategoryCreate,
    CategoryFields,
    GraduationPlan,
    PlanCategory,
    PlanCourse,
    PlanYear,
)

router = APIRouter(prefix="/api/graduation-plan", tags=["graduation plan"])


def _student(student_id: uuid.UUID, db: Session) -> Student:
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(404, "Student not found")
    return student


def _category(category_id: uuid.UUID, db: Session) -> GraduationCategory:
    category = db.get(GraduationCategory, category_id)
    if not category:
        raise HTTPException(404, "Category not found")
    return category


def _categories(student_id: uuid.UUID, db: Session) -> list[GraduationCategory]:
    return list(
        db.scalars(
            select(GraduationCategory)
            .where(GraduationCategory.student_id == student_id)
            .order_by(GraduationCategory.created_at, GraduationCategory.name)
        )
    )


def _plan(student_id: uuid.UUID, db: Session) -> GraduationPlan:
    """A course counts once its record is finalised with credit earned, under the same
    ninth-grade rule as the transcript."""
    courses: list[tuple[uuid.UUID, PlanCourse]] = []
    finalised = set()
    for record in official_records(student_id, db):
        finalised.add(record.enrollment_id)
        earned = float(record.official.credit_earned or 0)
        if earned:
            year = record.transcript_year or default_year(record, db)
            course = PlanCourse(title=record.official.title, year=year, credit_earned=earned)
            courses.append((record.subject_id, course))

    under_way = db.scalars(
        select(Enrollment)
        .where(
            Enrollment.student_id == student_id,
            Enrollment.status.in_((EnrollmentStatus.active, EnrollmentStatus.paused)),
        )
        .order_by(Enrollment.name)
    ).all()

    categories = []
    planned = set()
    for category in _categories(student_id, db):
        subject_ids = {subject.id for subject in category.subjects}
        planned |= subject_ids
        own = [course for subject_id, course in courses if subject_id in subject_ids]
        earned = round(sum(course.credit_earned for course in own), 2)
        wanted = float(category.credits)
        categories.append(
            PlanCategory(
                id=category.id,
                name=category.name,
                credits=wanted,
                subject_ids=sorted(subject_ids),
                earned=earned,
                remaining=round(max(0, wanted - earned), 2),
                courses=own,
                in_progress=[
                    e.name
                    for e in under_way
                    if e.subject_id in subject_ids and e.id not in finalised
                ],
            )
        )

    years: dict[str, float] = {}
    for _, course in courses:
        years[course.year] = round(years.get(course.year, 0) + course.credit_earned, 2)
    return GraduationPlan(
        categories=categories,
        required=round(sum(c.credits for c in categories), 2),
        earned=round(sum(min(c.earned, c.credits) for c in categories), 2),
        years=[PlanYear(name=name, earned=earned) for name, earned in years.items()],
        unplanned=[course for subject_id, course in courses if subject_id not in planned],
    )


def _subjects(
    payload: CategoryFields,
    student: Student,
    category_id: uuid.UUID | None,
    db: Session,
) -> list[Subject]:
    """The subjects named, each of the student's family and in no other category, so
    that no credit counts twice."""
    subjects = []
    for subject_id in dict.fromkeys(payload.subject_ids):
        subject = db.get(Subject, subject_id)
        if not subject or subject.family_id != student.family_id:
            raise HTTPException(404, "Subject not found")
        subjects.append(subject)
    for other in _categories(student.id, db):
        taken = {s.id for s in other.subjects} & {s.id for s in subjects}
        if other.id != category_id and taken:
            raise HTTPException(409, f"A subject is already counted under {other.name}.")
    return subjects


@router.get("", response_model=GraduationPlan)
def get_plan(student_id: uuid.UUID, db: Session = Depends(get_db)):
    _student(student_id, db)
    return _plan(student_id, db)


@router.post("/categories", response_model=GraduationPlan, status_code=201)
def add_category(payload: CategoryCreate, db: Session = Depends(get_db)):
    student = _student(payload.student_id, db)
    db.add(
        GraduationCategory(
            student_id=student.id,
            name=payload.name,
            credits=payload.credits,
            subjects=_subjects(payload, student, None, db),
        )
    )
    db.commit()
    return _plan(student.id, db)


@router.put("/categories/{category_id}", response_model=GraduationPlan)
def update_category(
    category_id: uuid.UUID, payload: CategoryFields, db: Session = Depends(get_db)
):
    category = _category(category_id, db)
    student = _student(category.student_id, db)
    category.subjects = _subjects(payload, student, category.id, db)
    category.name = payload.name
    category.credits = payload.credits
    db.commit()
    return _plan(student.id, db)


@router.delete("/categories/{category_id}", status_code=204)
def delete_category(category_id: uuid.UUID, db: Session = Depends(get_db)):
    """Removes the line from the plan; the course records stay."""
    db.delete(_category(category_id, db))
    db.commit()
