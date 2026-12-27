"""Finds a family's records by their words, using PostgreSQL full-text search. The text is
indexed as it is read, which is quick enough at the size of one family's records."""

from __future__ import annotations

import re
import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, literal_column, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models import (
    Assessment,
    Curriculum,
    Enrollment,
    EnrollmentLesson,
    InstructionRecord,
    LessonProgress,
    ReadingLogEntry,
    SchoolDay,
    Student,
    Subject,
    SubjectNote,
)
from app.schemas.search import SearchGroup, SearchHit, SearchResults

router = APIRouter(prefix="/api/search", tags=["search"])

# The most shown of each kind.
LIMIT = 50
_MAX_WORDS = 10
_ENGLISH = literal_column("'english'")


def _matcher(text: str):
    """A condition that every word typed begins a word of the columns, or nothing if no
    word was typed."""
    words = re.findall(r"[^\W_]+", text)[:_MAX_WORDS]
    if not words:
        return None
    query = func.to_tsquery(_ENGLISH, " & ".join(f"{word}:*" for word in words))

    def matches(*columns):
        return func.to_tsvector(_ENGLISH, func.concat_ws(" ", *columns)).op("@@")(query)

    return matches


def _join(*parts: str | None) -> str | None:
    return " · ".join(part for part in parts if part) or None


@router.get("", response_model=SearchResults)
def search(
    family_id: uuid.UUID,
    q: str = Query("", max_length=200),
    student_id: uuid.UUID | None = None,
    start: date | None = None,
    end: date | None = None,
    db: Session = Depends(get_db),
):
    """Records holding every word. With a range of dates, only records that have a date
    in it are found, which leaves curricula out."""
    students = {
        s.id: s.name for s in db.scalars(select(Student).where(Student.family_id == family_id))
    }
    if student_id is not None:
        if student_id not in students:
            raise HTTPException(404, "Student not found")
        chosen = [student_id]
    else:
        chosen = list(students)
    matches = _matcher(q)
    if matches is None:
        return SearchResults(groups=[])

    subjects = {
        s.id: s.name for s in db.scalars(select(Subject).where(Subject.family_id == family_id))
    }

    def dated(statement, column):
        if start:
            statement = statement.where(column >= start)
        if end:
            statement = statement.where(column <= end)
        return statement

    groups: list[SearchGroup] = []

    def group(kind: str, statement, hit) -> None:
        rows = db.execute(statement.limit(LIMIT + 1)).all()
        if rows:
            groups.append(
                SearchGroup(
                    kind=kind,
                    results=[hit(*row) for row in rows[:LIMIT]],
                    more=len(rows) > LIMIT,
                )
            )

    def of(student: uuid.UUID, **fields) -> SearchHit:
        return SearchHit(student_id=student, student_name=students[student], **fields)

    group(
        "activities",
        dated(
            select(InstructionRecord, SchoolDay)
            .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
            .where(
                SchoolDay.student_id.in_(chosen),
                matches(InstructionRecord.activity_description, InstructionRecord.notes),
            )
            .order_by(SchoolDay.date.desc(), InstructionRecord.created_at.desc()),
            SchoolDay.date,
        ),
        lambda record, day: of(
            day.student_id,
            id=record.id,
            title=record.activity_description or subjects.get(record.subject_id, "Activity"),
            text=record.notes,
            subject=subjects.get(record.subject_id),
            date=day.date,
        ),
    )
    group(
        "days",
        dated(
            select(SchoolDay)
            .where(SchoolDay.student_id.in_(chosen), matches(SchoolDay.notes))
            .order_by(SchoolDay.date.desc()),
            SchoolDay.date,
        ),
        lambda day: of(day.student_id, id=day.id, title="Day note", text=day.notes, date=day.date),
    )
    group(
        "assignments",
        dated(
            select(Assessment)
            .where(
                Assessment.student_id.in_(chosen), matches(Assessment.name, Assessment.notes)
            )
            .order_by(Assessment.date.desc().nulls_first(), Assessment.name),
            Assessment.date,
        ),
        lambda work: of(
            work.student_id,
            id=work.id,
            title=work.name,
            text=work.notes,
            subject=subjects.get(work.subject_id),
            date=work.date,
            enrollment_id=work.enrollment_id,
        ),
    )
    group(
        "notes",
        dated(
            select(SubjectNote)
            .where(SubjectNote.student_id.in_(chosen), matches(SubjectNote.text))
            .order_by(SubjectNote.date.desc()),
            SubjectNote.date,
        ),
        lambda note: of(
            note.student_id,
            id=note.id,
            title=subjects.get(note.subject_id, "Note"),
            text=note.text,
            date=note.date,
            enrollment_id=note.enrollment_id,
        ),
    )

    # A book is dated by when it was finished, or else started.
    read = func.coalesce(ReadingLogEntry.finished_date, ReadingLogEntry.started_date)
    group(
        "books",
        dated(
            select(ReadingLogEntry)
            .where(
                ReadingLogEntry.student_id.in_(chosen),
                matches(ReadingLogEntry.title, ReadingLogEntry.author, ReadingLogEntry.notes),
            )
            .order_by(read.desc().nulls_first(), ReadingLogEntry.title),
            read,
        ),
        lambda book: of(
            book.student_id,
            id=book.id,
            title=book.title,
            text=_join(book.author, book.notes),
            date=book.finished_date or book.started_date,
        ),
    )

    # A lesson is dated when it has been completed.
    completed = (
        select(LessonProgress.completed_date)
        .where(
            LessonProgress.enrollment_id == EnrollmentLesson.enrollment_id,
            LessonProgress.number == EnrollmentLesson.number,
        )
        .correlate(EnrollmentLesson)
        .scalar_subquery()
    )
    group(
        "lessons",
        dated(
            select(EnrollmentLesson, Enrollment, completed)
            .join(Enrollment, EnrollmentLesson.enrollment_id == Enrollment.id)
            .where(
                Enrollment.student_id.in_(chosen),
                matches(
                    EnrollmentLesson.name,
                    EnrollmentLesson.unit,
                    EnrollmentLesson.description,
                    EnrollmentLesson.notes,
                ),
            )
            .order_by(Enrollment.name, Enrollment.id, EnrollmentLesson.number),
            completed,
        ),
        lambda lesson, enrollment, day: of(
            enrollment.student_id,
            id=lesson.id,
            title=f"Lesson {lesson.number}: {lesson.name}",
            text=_join(enrollment.name, lesson.unit, lesson.description, lesson.notes),
            subject=subjects.get(enrollment.subject_id),
            date=day,
            enrollment_id=enrollment.id,
        ),
    )

    if start or end:
        return SearchResults(groups=groups)

    def curriculum_words(model):
        return matches(model.name, model.publisher, model.description)

    group(
        "curricula",
        select(Enrollment)
        .where(Enrollment.student_id.in_(chosen), curriculum_words(Enrollment))
        .order_by(Enrollment.name, Enrollment.id),
        lambda enrollment: of(
            enrollment.student_id,
            id=enrollment.id,
            title=enrollment.name,
            text=_join(enrollment.publisher, enrollment.description),
            subject=subjects.get(enrollment.subject_id),
            enrollment_id=enrollment.id,
        ),
    )
    if student_id is None:
        group(
            "library",
            select(Curriculum)
            .where(
                Curriculum.family_id == family_id,
                Curriculum.id.not_in(select(Enrollment.curriculum_id)),
                curriculum_words(Curriculum),
            )
            .order_by(Curriculum.name),
            lambda entry: SearchHit(
                id=entry.id,
                title=entry.name,
                text=_join(entry.publisher, entry.description),
                subject=subjects.get(entry.subject_id),
            ),
        )
    return SearchResults(groups=groups)
