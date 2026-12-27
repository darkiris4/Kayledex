"""Derivations over a curriculum's structure and an enrollment's progress. Nothing
here is stored: lesson lists, counts and percentages are computed from the rows."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date

from app.models import Curriculum, Enrollment, LessonStatus, TrackingMethod

DONE_STATUSES = (LessonStatus.completed, LessonStatus.mastered)
# A lesson in one of these statuses can still be the next one to work on.
OPEN_STATUSES = (LessonStatus.not_started, LessonStatus.in_progress)

LESSON_FIELDS = ("name", "unit", "description", "estimated_minutes", "assignment_templates")
STRUCTURE_FIELDS = (
    "name",
    "publisher",
    "grade_level",
    "description",
    "tracking",
    "lesson_count",
    "goal_hours",
)


def default_lesson_name(number: int) -> str:
    return f"Lesson {number}"


def lesson_numbers(structure: Curriculum | Enrollment) -> list[int]:
    counted = range(1, (structure.lesson_count or 0) + 1)
    return sorted(set(counted) | {lesson.number for lesson in structure.lessons})


def counted_key(curriculum_id: uuid.UUID, number: int) -> uuid.UUID:
    """The key of a lesson that only a count gives, the same in the library and in every
    copy of it."""
    return uuid.uuid5(curriculum_id, str(number))


def lesson_keys(
    structure: Curriculum | Enrollment, curriculum_id: uuid.UUID
) -> dict[int, uuid.UUID | None]:
    """The key of each lesson by its number. A number without a row has none when the
    lesson that started there has a row elsewhere."""
    rows = {lesson.number: lesson.key for lesson in structure.lessons}
    used = set(rows.values())
    keys: dict[int, uuid.UUID | None] = {}
    for number in lesson_numbers(structure):
        key = rows.get(number)
        if key is None:
            counted = counted_key(curriculum_id, number)
            key = None if counted in used else counted
        keys[number] = key
    return keys


@dataclass
class Progress:
    total: int  # required lessons: all of them, less the excused ones
    completed: int  # completed or mastered
    excused: int
    skipped: int
    percentage: float
    next_lesson: int | None


def progress_of(enrollment: Enrollment, as_of: date | None = None) -> Progress:
    """Progress over the enrollment's lessons. With as_of, a lesson completed after that
    date does not count as done."""
    numbers = lesson_numbers(enrollment) if enrollment.tracking == TrackingMethod.lessons else []
    rows = {row.number: row for row in enrollment.progress}

    statuses: dict[int, LessonStatus] = {}
    for number in numbers:
        row = rows.get(number)
        status = row.status if row else LessonStatus.not_started
        if as_of and row and row.completed_date and row.completed_date > as_of:
            status = LessonStatus.not_started
        statuses[number] = status

    excused = sum(1 for s in statuses.values() if s == LessonStatus.excused)
    completed = sum(1 for s in statuses.values() if s in DONE_STATUSES)
    total = len(numbers) - excused
    return Progress(
        total=total,
        completed=completed,
        excused=excused,
        skipped=sum(1 for s in statuses.values() if s == LessonStatus.skipped),
        percentage=round(completed / total * 100, 1) if total else 0.0,
        next_lesson=next((n for n, s in statuses.items() if s in OPEN_STATUSES), None),
    )
