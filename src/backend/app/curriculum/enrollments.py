"""Operations on enrollments shared by the API, the reports and the calendar."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.attendance import ATTENDANCE_STATUSES
from app.curriculum.structure import (
    LESSON_FIELDS,
    STRUCTURE_FIELDS,
    default_lesson_name,
    lesson_keys,
    lesson_numbers,
)
from app.models import (
    Assessment,
    Curriculum,
    CurriculumLesson,
    Enrollment,
    EnrollmentLesson,
    EnrollmentStatus,
    InstructionRecord,
    SchoolDay,
    SchoolYear,
)


def linked_lesson_numbers(enrollment_id: uuid.UUID, db: Session) -> set[int]:
    """Lessons that an assessment or a logged activity points at."""
    numbers: set[int] = set()
    for model in (Assessment, InstructionRecord):
        numbers.update(
            db.scalars(
                select(model.lesson_number).where(
                    model.enrollment_id == enrollment_id, model.lesson_number.is_not(None)
                )
            ).all()
        )
    return numbers


def add_lesson_rows(enrollment: Enrollment, numbers) -> None:
    """Gives each of the numbers a lesson row, where it has none, so that the lesson
    keeps its key when the lessons around it change."""
    keys = lesson_keys(enrollment, enrollment.curriculum_id)
    present = {row.number for row in enrollment.lessons}
    for number in sorted(set(numbers) - present):
        enrollment.lessons.append(
            EnrollmentLesson(
                number=number,
                key=keys.get(number) or uuid.uuid4(),
                name=default_lesson_name(number),
            )
        )


def renumber_lessons(enrollment: Enrollment, moves: dict[int, int], db: Session) -> None:
    """Renumbers lessons from each old number to its new one. Definitions, notes, progress
    and the work linked to a lesson move with it. No new number may belong to a lesson
    that stays where it is."""
    moved = {old: new for old, new in moves.items() if old != new}
    add_lesson_rows(enrollment, moved)
    db.flush()
    rows = [row for row in (*enrollment.lessons, *enrollment.progress) if row.number in moved]
    targets = [moved[row.number] for row in rows]
    for row in enrollment.lessons:
        # A name that only states the number follows the number.
        if row.number in moved and row.name == default_lesson_name(row.number):
            row.name = default_lesson_name(moved[row.number])
    linked = [
        record
        for model in (Assessment, InstructionRecord)
        for record in db.scalars(
            select(model).where(
                model.enrollment_id == enrollment.id, model.lesson_number.in_(moved)
            )
        ).all()
    ]
    # Numbers are unique within an enrollment, so rows pass through unused ones.
    for row in rows:
        row.number = -row.number
    db.flush()
    for row, number in zip(rows, targets):
        row.number = number
    for record in linked:
        record.lesson_number = moved[record.lesson_number]
    db.flush()


def copy_lesson(source: CurriculumLesson) -> EnrollmentLesson:
    return EnrollmentLesson(
        number=source.number,
        key=source.key,
        **{field: getattr(source, field) for field in LESSON_FIELDS},
    )


def new_enrollment(student_id: uuid.UUID, curriculum: Curriculum) -> Enrollment:
    """An enrollment holding its own copy of the curriculum's structure."""
    return Enrollment(
        student_id=student_id,
        curriculum_id=curriculum.id,
        subject_id=curriculum.subject_id,
        copied_at=datetime.now(timezone.utc),
        lessons=[copy_lesson(lesson) for lesson in curriculum.lessons],
        **{field: getattr(curriculum, field) for field in STRUCTURE_FIELDS},
    )


def structure_snapshot(structure: Curriculum | Enrollment) -> tuple:
    """Comparable form of a structure, for telling whether two differ."""
    rows = {lesson.number: lesson for lesson in structure.lessons}
    lessons = []
    for number in lesson_numbers(structure):
        row = rows.get(number)
        if row is None:
            lessons.append((number, default_lesson_name(number), None, None, None, None))
        else:
            lessons.append(
                (number, *(getattr(row, field) or None for field in LESSON_FIELDS))
            )
    fields = [getattr(structure, field) for field in STRUCTURE_FIELDS if field != "lesson_count"]
    if fields[-1] is not None:
        fields[-1] = float(fields[-1])
    return (*fields, tuple(lessons))


def apply_library(enrollment: Enrollment, curriculum: Curriculum, db: Session) -> None:
    """Replaces the enrollment's copy with the library's structure, in the library's
    order. Lessons map by key, never by number, so progress, notes and linked work stay
    with their lesson. A lesson the library does not have is kept when it has any of
    them, at its own number if the library leaves that free."""
    rows = {lesson.number: lesson for lesson in enrollment.lessons}
    worked = {row.number for row in enrollment.progress} | linked_lesson_numbers(enrollment.id, db)
    keep = worked | {number for number, lesson in rows.items() if lesson.notes}
    old_keys = lesson_keys(enrollment, enrollment.curriculum_id)
    library = {lesson.number: lesson for lesson in curriculum.lessons}
    library_numbers = lesson_numbers(curriculum)
    target = {
        key: number
        for number, key in lesson_keys(curriculum, curriculum.id).items()
        if key is not None
    }

    old_numbers = set(old_keys) | worked
    moves = {n: target[old_keys[n]] for n in old_numbers if old_keys.get(n) in target}
    taken = set(library_numbers)
    last = max(taken | old_numbers, default=0)
    unmatched = sorted(keep - set(moves))
    for number in unmatched:
        if number in taken:
            last += 1
            moves[number] = last
        else:
            moves[number] = number
        taken.add(moves[number])

    for number, lesson in rows.items():
        if number not in moves:
            enrollment.lessons.remove(lesson)
    db.flush()
    add_lesson_rows(enrollment, unmatched)
    renumber_lessons(enrollment, moves, db)

    rows = {lesson.number: lesson for lesson in enrollment.lessons}
    added = []
    for number in library_numbers:
        source, row = library.get(number), rows.get(number)
        if source is not None and row is not None:
            row.key = source.key
            for field in LESSON_FIELDS:
                setattr(row, field, getattr(source, field))
        elif source is not None:
            added.append(copy_lesson(source))
        elif row is not None:
            # Only the count gives this lesson, so a row is needed for its notes alone.
            if row.notes:
                row.name = default_lesson_name(number)
            else:
                enrollment.lessons.remove(row)
    db.flush()
    enrollment.lessons.extend(added)

    for field in STRUCTURE_FIELDS:
        setattr(enrollment, field, getattr(curriculum, field))
    enrollment.copied_at = datetime.now(timezone.utc)
    db.flush()


def minutes_logged(enrollment_id: uuid.UUID, db: Session) -> int:
    """Hours are counted like attendance hours: only those of days that count."""
    return db.scalar(
        select(func.coalesce(func.sum(InstructionRecord.duration_minutes), 0))
        .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
        .where(
            InstructionRecord.enrollment_id == enrollment_id,
            SchoolDay.status.in_(ATTENDANCE_STATUSES),
        )
    )


def in_use_interval(enrollment: Enrollment, today: date) -> tuple[date, date] | None:
    start = enrollment.started_date
    if start is None:
        return None
    if enrollment.status == EnrollmentStatus.active:
        end = today
    elif enrollment.status == EnrollmentStatus.planned:
        end = start
    elif enrollment.status == EnrollmentStatus.completed and enrollment.completed_date:
        end = enrollment.completed_date
    else:
        events = enrollment.status_history
        end = events[-1].date if events else start
    return start, max(start, end)


def enrollments_in_year(school_year: SchoolYear, db: Session) -> list[Enrollment]:
    """The student's enrollments in use at some time during the school year: those
    under way between its dates, and those with work recorded in it."""
    enrollments = db.scalars(
        select(Enrollment)
        .where(Enrollment.student_id == school_year.student_id)
        .order_by(Enrollment.created_at, Enrollment.id)
    ).all()
    start, end = school_year.start_date, school_year.end_date

    worked = set(
        db.scalars(
            select(Assessment.enrollment_id).where(
                Assessment.student_id == school_year.student_id,
                Assessment.date >= start,
                Assessment.date <= end,
            )
        ).all()
    )
    worked |= set(
        db.scalars(
            select(InstructionRecord.enrollment_id)
            .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
            .where(SchoolDay.school_year_id == school_year.id)
        ).all()
    )

    today = date.today()
    result = []
    for enrollment in enrollments:
        interval = in_use_interval(enrollment, today)
        overlaps = interval is not None and interval[0] <= end and interval[1] >= start
        dated_lesson = any(
            row.completed_date and start <= row.completed_date <= end for row in enrollment.progress
        )
        if overlaps or dated_lesson or enrollment.id in worked:
            result.append(enrollment)
    return result
