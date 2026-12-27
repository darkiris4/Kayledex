from __future__ import annotations

import uuid
from datetime import date

from pydantic import BaseModel

from app.models import SchoolDayStatus
from app.schemas.school_year import SchoolYearRead
from app.schemas.student import StudentRead


class DashboardTodayRecord(BaseModel):
    id: uuid.UUID
    subject_name: str
    activity_description: str | None
    duration_minutes: int | None
    completed: bool


class DashboardToday(BaseModel):
    date: date
    status: SchoolDayStatus | None  # as the calendar marks the day
    records: list[DashboardTodayRecord]
    total_minutes: int


class DashboardWeek(BaseModel):
    start: date
    end: date
    school_days: int | float  # halves where a partial day counts as half
    total_minutes: int


class DashboardYear(BaseModel):
    instructional_days: int | float


class DashboardSummary(BaseModel):
    student: StudentRead
    active_school_year: SchoolYearRead | None
    today: DashboardToday
    this_week: DashboardWeek
    this_year: DashboardYear


class DashboardHistoryDay(BaseModel):
    date: date
    status: SchoolDayStatus
    activity_count: int
    total_minutes: int
    subjects: list[str]  # each once, by name


class DashboardCurriculum(BaseModel):
    subject: str
    name: str
    progress: str  # lessons done, hours toward the goal, or hours this week
    grade: str | None  # the letter, or the percentage without a scale
    grade_percentage: float | None
    summary: str  # the progress, followed by the grade when there is one


class DashboardLearning(BaseModel):
    student: str
    expected_grade: str | None  # of the current school year
    week_hours: float
    week_days: int | float  # school days of this week with logged activity
    curricula: list[DashboardCurriculum]
