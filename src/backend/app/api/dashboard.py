import uuid
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.attendance import ATTENDANCE_STATUSES, partial_day_count, school_days
from app.core.db import get_db
from app.core.grading import active_scale, grade_of
from app.curriculum.enrollments import minutes_logged
from app.curriculum.structure import progress_of
from app.models import (
    Assessment,
    Enrollment,
    EnrollmentStatus,
    InstructionRecord,
    SchoolDay,
    SchoolYear,
    Student,
    Subject,
    TrackingMethod,
)
from app.schemas.dashboard import (
    DashboardCurriculum,
    DashboardHistoryDay,
    DashboardLearning,
    DashboardSummary,
    DashboardToday,
    DashboardTodayRecord,
    DashboardWeek,
    DashboardYear,
)

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("", response_model=DashboardSummary)
def get_dashboard(student_id: uuid.UUID, db: Session = Depends(get_db)):
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(404, "Student not found")

    today = date.today()
    school_year = db.scalar(
        select(SchoolYear).where(
            SchoolYear.student_id == student_id,
            SchoolYear.start_date <= today,
            SchoolYear.end_date >= today,
        )
    )

    week_start = today - timedelta(days=today.weekday())
    week_end = week_start + timedelta(days=6)

    today_records: list[DashboardTodayRecord] = []
    today_total_minutes = 0
    today_status = db.scalar(
        select(SchoolDay.status).where(
            SchoolDay.student_id == student_id, SchoolDay.date == today
        )
    )
    week_school_days = 0
    week_total_minutes = 0
    year_instructional_days = 0

    if school_year is not None:
        partial = partial_day_count(student_id, db)
        today_day = db.scalar(
            select(SchoolDay).where(
                SchoolDay.school_year_id == school_year.id,
                SchoolDay.date == today,
            )
        )
        if today_day is not None:
            records = db.scalars(
                select(InstructionRecord).where(InstructionRecord.school_day_id == today_day.id)
            ).all()
            for record in records:
                subject = db.get(Subject, record.subject_id)
                today_records.append(
                    DashboardTodayRecord(
                        id=record.id,
                        subject_name=subject.name if subject else "Unknown",
                        activity_description=record.activity_description,
                        duration_minutes=record.duration_minutes,
                        completed=record.completed,
                    )
                )
                today_total_minutes += record.duration_minutes or 0

        week = db.execute(
            select(SchoolDay.id, SchoolDay.status).where(
                SchoolDay.school_year_id == school_year.id,
                SchoolDay.date >= week_start,
                SchoolDay.date <= week_end,
                SchoolDay.status.in_(ATTENDANCE_STATUSES),
            )
        ).all()
        week_day_ids = [day.id for day in week]
        week_school_days = school_days((day.status for day in week), partial)
        if week_day_ids:
            week_total_minutes = (
                db.scalar(
                    select(func.coalesce(func.sum(InstructionRecord.duration_minutes), 0)).where(
                        InstructionRecord.school_day_id.in_(week_day_ids)
                    )
                )
                or 0
            )

        year_instructional_days = school_days(
            db.scalars(
                select(SchoolDay.status).where(SchoolDay.school_year_id == school_year.id)
            ),
            partial,
        )

    return DashboardSummary(
        student=student,
        active_school_year=school_year,
        today=DashboardToday(
            date=today,
            status=today_status,
            records=today_records,
            total_minutes=today_total_minutes,
        ),
        this_week=DashboardWeek(
            start=week_start,
            end=week_end,
            school_days=week_school_days,
            total_minutes=week_total_minutes,
        ),
        this_year=DashboardYear(instructional_days=year_instructional_days),
    )


@router.get("/history", response_model=list[DashboardHistoryDay])
def get_dashboard_history(
    student_id: uuid.UUID, days: int = Query(5, ge=1, le=31), db: Session = Depends(get_db)
):
    """The latest days before today that have logged activity, newest first."""
    if not db.get(Student, student_id):
        raise HTTPException(404, "Student not found")

    logged = (
        select(SchoolDay.date)
        .join(InstructionRecord, InstructionRecord.school_day_id == SchoolDay.id)
        .where(SchoolDay.student_id == student_id, SchoolDay.date < date.today())
        .distinct()
        .order_by(SchoolDay.date.desc())
        .limit(days)
    )
    rows = db.execute(
        select(SchoolDay.date, SchoolDay.status, InstructionRecord.duration_minutes, Subject.name)
        .join(InstructionRecord, InstructionRecord.school_day_id == SchoolDay.id)
        .join(Subject, InstructionRecord.subject_id == Subject.id)
        .where(SchoolDay.student_id == student_id, SchoolDay.date.in_(logged))
        .order_by(SchoolDay.date.desc())
    ).all()

    history: dict[date, list] = {}
    for row in rows:
        history.setdefault(row.date, []).append(row)
    return [
        DashboardHistoryDay(
            date=day,
            status=of_day[0].status,
            activity_count=len(of_day),
            total_minutes=sum(row.duration_minutes or 0 for row in of_day),
            subjects=sorted({row.name for row in of_day}),
        )
        for day, of_day in history.items()
    ]


def _number(value: float) -> str:
    """To one decimal, without a trailing zero."""
    return f"{round(value, 1):g}"


def _hours(minutes: int) -> str:
    text = _number(minutes / 60)
    return f"{text} {'hour' if text == '1' else 'hours'}"


def _progress_line(enrollment: Enrollment, week_minutes: int, db: Session) -> str:
    if enrollment.tracking == TrackingMethod.lessons:
        progress = progress_of(enrollment)
        noun = "lesson" if progress.total == 1 else "lessons"
        return f"{progress.completed} of {progress.total} {noun}"
    if enrollment.tracking == TrackingMethod.goal:
        logged = minutes_logged(enrollment.id, db)
        if not enrollment.goal_hours:
            return _hours(logged)
        goal = float(enrollment.goal_hours)
        unit = "hour" if goal == 1 else "hours"
        return f"{_number(logged / 60)} of {_number(goal)} {unit}"
    return f"{_hours(week_minutes)} this week"


@router.get("/learning", response_model=DashboardLearning)
def get_dashboard_learning(student_id: uuid.UUID, db: Session = Depends(get_db)):
    """What the student is working on, one entry for each active curriculum. Grades
    belong to a curriculum; none is combined across curricula."""
    student = db.get(Student, student_id)
    if not student:
        raise HTTPException(404, "Student not found")

    today = date.today()
    week_start = today - timedelta(days=today.weekday())
    school_year = db.scalar(
        select(SchoolYear).where(
            SchoolYear.student_id == student_id,
            SchoolYear.start_date <= today,
            SchoolYear.end_date >= today,
        )
    )

    logged = db.execute(
        select(
            SchoolDay.date,
            SchoolDay.status,
            InstructionRecord.enrollment_id,
            InstructionRecord.duration_minutes,
        )
        .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
        .where(
            SchoolDay.student_id == student_id,
            SchoolDay.date >= week_start,
            SchoolDay.date <= week_start + timedelta(days=6),
            SchoolDay.status.in_(ATTENDANCE_STATUSES),
        )
    ).all()
    week_minutes = sum(row.duration_minutes or 0 for row in logged)

    scale = active_scale(student_id, db)
    enrollments = db.scalars(
        select(Enrollment)
        .where(
            Enrollment.student_id == student_id,
            Enrollment.status == EnrollmentStatus.active,
        )
        .options(
            joinedload(Enrollment.subject),
            selectinload(Enrollment.lessons),
            selectinload(Enrollment.progress),
        )
    ).all()
    assignments: dict[uuid.UUID, list[Assessment]] = {e.id: [] for e in enrollments}
    for assignment in db.scalars(
        select(Assessment).where(Assessment.enrollment_id.in_(list(assignments)))
    ):
        assignments[assignment.enrollment_id].append(assignment)
    curricula = []
    for enrollment in enrollments:
        this_week = sum(
            row.duration_minutes or 0 for row in logged if row.enrollment_id == enrollment.id
        )
        progress = _progress_line(enrollment, this_week, db)
        result = grade_of(assignments[enrollment.id], scale)
        grade = None
        if result.percentage is not None:
            grade = result.letter or f"{result.percentage:g}%"
        curricula.append(
            DashboardCurriculum(
                subject=enrollment.subject.name.strip(),
                name=enrollment.name,
                progress=progress,
                grade=grade,
                grade_percentage=result.percentage,
                summary=f"{progress} · {grade}" if grade else progress,
            )
        )
    curricula.sort(key=lambda entry: (entry.subject, entry.name))

    return DashboardLearning(
        student=student.name,
        expected_grade=school_year.grade if school_year else None,
        week_hours=round(week_minutes / 60, 1),
        week_days=school_days(
            {row.date: row.status for row in logged}.values(),
            partial_day_count(student_id, db),
        ),
        curricula=curricula,
    )
