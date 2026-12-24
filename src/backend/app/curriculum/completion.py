"""What the completion review of an enrollment is derived from: whether it has reached
full progress, the evidence for it, the name of the course it may fulfil and the
curricula that could follow. Only confirming a completion stores anything."""

from __future__ import annotations

import hashlib
import json

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.grading import active_scale, grade_of
from app.curriculum.enrollments import minutes_logged
from app.curriculum.structure import DONE_STATUSES, lesson_numbers, progress_of
from app.models import (
    Assessment,
    AssignmentStatus,
    Curriculum,
    Enrollment,
    EnrollmentStatus,
    LessonStatus,
    Student,
    Subject,
    TrackingMethod,
)

FINISHABLE_STATUSES = (EnrollmentStatus.active, EnrollmentStatus.paused)
OPEN_ENROLLMENT_STATUSES = (
    EnrollmentStatus.planned,
    EnrollmentStatus.active,
    EnrollmentStatus.paused,
)
NUMBERED_GRADES = tuple(
    f"{n}{ {1: 'st', 2: 'nd', 3: 'rd'}.get(n, 'th') }" for n in range(1, 13)
)
GRADE_ORDER = ("Pre-K", "Kindergarten", *NUMBERED_GRADES)
HISTORY_LIMIT = 2
LIBRARY_LIMIT = 4


def has_full_progress(enrollment: Enrollment, minutes: int) -> bool:
    """Whether every required lesson is done, or the hours of a goal are reached. A
    curriculum with no fixed end never is."""
    if enrollment.tracking == TrackingMethod.lessons:
        progress = progress_of(enrollment)
        return progress.total > 0 and progress.completed == progress.total
    if enrollment.tracking == TrackingMethod.goal and enrollment.goal_hours:
        return minutes >= float(enrollment.goal_hours) * 60
    return False


def lesson_state(enrollment: Enrollment) -> str:
    """Changes whenever lessons are added, removed or change status."""
    statuses = {row.number: row.status.value for row in enrollment.progress}
    state: list = [enrollment.tracking.value]
    if enrollment.tracking == TrackingMethod.lessons:
        state += [(number, statuses.get(number)) for number in lesson_numbers(enrollment)]
    elif enrollment.goal_hours:
        state.append(float(enrollment.goal_hours))
    return hashlib.sha256(json.dumps(state).encode()).hexdigest()


def review_due(enrollment: Enrollment, minutes: int) -> bool:
    return (
        enrollment.status in FINISHABLE_STATUSES
        and has_full_progress(enrollment, minutes)
        and enrollment.review_dismissed != lesson_state(enrollment)
    )


def evidence(enrollment: Enrollment, db: Session) -> dict:
    progress = progress_of(enrollment)
    assignments = db.scalars(
        select(Assessment).where(Assessment.enrollment_id == enrollment.id)
    ).all()
    grade = grade_of(assignments, active_scale(enrollment.student_id, db))
    mastered = 0
    if enrollment.tracking == TrackingMethod.lessons:
        mastered = sum(1 for r in enrollment.progress if r.status == LessonStatus.mastered)
    return {
        "lessons_total": progress.total,
        "lessons_completed": progress.completed,
        "lessons_mastered": mastered,
        "lessons_excused": progress.excused,
        "lessons_skipped": progress.skipped,
        "lessons_outstanding": progress.total - progress.completed,
        "scored_assignments": sum(
            1
            for a in assignments
            if a.status == AssignmentStatus.done and grade_of([a], None).percentage is not None
        ),
        "grade_percentage": grade.percentage,
        "grade_letter": grade.letter,
        "minutes_logged": minutes_logged(enrollment.id, db),
    }


def outstanding_numbers(enrollment: Enrollment) -> list[int]:
    if enrollment.tracking != TrackingMethod.lessons:
        return []
    closed = {
        row.number
        for row in enrollment.progress
        if row.status in (*DONE_STATUSES, LessonStatus.excused)
    }
    return [number for number in lesson_numbers(enrollment) if number not in closed]


def suggested_course_title(enrollment: Enrollment, db: Session) -> str:
    if enrollment.course_title:
        return enrollment.course_title
    subject = db.get(Subject, enrollment.subject_id).name.strip()
    level = enrollment.grade_level
    if level in NUMBERED_GRADES:
        return f"{level} Grade {subject}"
    if level in GRADE_ORDER:
        return f"{level} {subject}"
    return subject


def _followers(enrollment: Enrollment, db: Session) -> list[Curriculum]:
    """The curricula the family started after this one before, most frequent first. A
    recorded predecessor decides; for an enrollment completed without one, it is the
    next curriculum the student started in the same subject."""
    family_id = db.get(Student, enrollment.student_id).family_id
    previous = db.scalars(
        select(Enrollment)
        .join(Student, Enrollment.student_id == Student.id)
        .where(
            Student.family_id == family_id,
            Enrollment.curriculum_id == enrollment.curriculum_id,
            Enrollment.id != enrollment.id,
        )
        .order_by(Enrollment.created_at, Enrollment.id)
    ).all()

    counts: dict = {}
    for earlier in previous:
        following = db.scalars(
            select(Enrollment)
            .where(Enrollment.predecessor_id == earlier.id)
            .order_by(Enrollment.created_at)
        ).all()
        if not following and earlier.completed_date:
            following = db.scalars(
                select(Enrollment)
                .where(
                    Enrollment.student_id == earlier.student_id,
                    Enrollment.subject_id == earlier.subject_id,
                    Enrollment.curriculum_id != earlier.curriculum_id,
                    Enrollment.started_date >= earlier.completed_date,
                )
                .order_by(Enrollment.started_date, Enrollment.created_at)
                .limit(1)
            ).all()
        for later in following:
            counts[later.curriculum_id] = counts.get(later.curriculum_id, 0) + 1
    return [db.get(Curriculum, key) for key in sorted(counts, key=lambda k: -counts[k])]


def next_curricula(
    enrollment: Enrollment, db: Session
) -> tuple[list[Curriculum], list[Curriculum]]:
    """Suggestions from the family's history, then other library entries of the subject,
    those at or above this grade level first. A curriculum the student already has
    planned or under way is in neither, and one already completed is not offered from
    the library."""
    own = db.scalars(
        select(Enrollment).where(Enrollment.student_id == enrollment.student_id)
    ).all()
    taken = {enrollment.curriculum_id}
    taken |= {e.curriculum_id for e in own if e.status in OPEN_ENROLLMENT_STATUSES}

    history = [
        c for c in _followers(enrollment, db) if not c.archived and c.id not in taken
    ][:HISTORY_LIMIT]

    skip = taken | {c.id for c in history}
    skip |= {e.curriculum_id for e in own if e.status == EnrollmentStatus.completed}
    entries = db.scalars(
        select(Curriculum).where(
            Curriculum.subject_id == enrollment.subject_id, Curriculum.archived.is_(False)
        )
    ).all()

    def rank(entry: Curriculum) -> tuple:
        if entry.grade_level not in GRADE_ORDER or enrollment.grade_level not in GRADE_ORDER:
            return (1, 0, entry.name)
        step = GRADE_ORDER.index(entry.grade_level) - GRADE_ORDER.index(enrollment.grade_level)
        return (0, step, entry.name) if step >= 0 else (2, -step, entry.name)

    library = sorted((c for c in entries if c.id not in skip), key=rank)[:LIBRARY_LIMIT]
    return history, library
