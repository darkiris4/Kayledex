"""Upgrades a database holding data in the course-based schema and checks what comes
out. The data is written in a database of its own, created and dropped by the test."""

from __future__ import annotations

import os
import subprocess
import sys
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.core.config import settings

BACKEND = Path(__file__).resolve().parent.parent
BEFORE = "c3d4e5f6a7b8"
AFTER = "d4e5f6a7b8c9"

IDS = {
    name: str(uuid.uuid4())
    for name in (
        "family", "ann", "ben", "math", "past", "now", "ben_now",
        "past_math", "math_a", "math_b", "no_book", "ben_math",
        "past_book", "book_a", "book_b", "ben_book",
        "done", "started", "waiting", "repeat", "unnumbered", "ben_lesson",
        "day", "by_lesson", "by_course", "by_book", "unlinked", "record",
    )
}

SEED = """
INSERT INTO families (id, name, created_at, updated_at) VALUES (:family, 'F', now(), now());
INSERT INTO students (id, family_id, name, active, created_at, updated_at) VALUES
  (:ann, :family, 'Ann', true, now(), now()), (:ben, :family, 'Ben', true, now(), now());
INSERT INTO subjects (id, family_id, name, active, created_at, updated_at)
  VALUES (:math, :family, 'Math', true, now(), now());
INSERT INTO school_years (id, student_id, name, start_date, end_date, active,
  track_instructional_days, track_instructional_hours, created_at, updated_at) VALUES
  (:past, :ann, 'Past', '2001-08-01', '2002-05-31', true, true, true, now(), now()),
  (:now, :ann, 'Now', current_date - 30, current_date + 30, true, true, true, now(), now()),
  (:ben_now, :ben, 'Now', current_date - 30, current_date + 30, true, true, true, now(), now());
INSERT INTO courses (id, school_year_id, subject_id, name, created_at, updated_at) VALUES
  (:past_math, :past, :math, 'Math 1', now(), now()),
  (:math_a, :now, :math, 'Math 2', now(), now()),
  (:no_book, :now, :math, 'Math Games', now(), now()),
  (:ben_math, :ben_now, :math, 'Math 1', now(), now());
INSERT INTO curricula (id, course_id, name, publisher, created_at, updated_at) VALUES
  (:past_book, :past_math, 'Book One', 'Pub', now(), now()),
  (:book_a, :math_a, 'Book Two', NULL, now(), now()),
  (:book_b, :math_a, 'Drills', NULL, now(), now()),
  (:ben_book, :ben_math, ' book one ', 'PUB', now(), now());
INSERT INTO lessons (id, curriculum_id, number, name, completion_status, completed_date,
  notes, created_at, updated_at) VALUES
  (:done, :book_a, 38, 'Done', 'complete', current_date - 3, 'Kept note', now(), now()),
  (:started, :book_a, 39, 'Started', 'in_progress', NULL, NULL, now(), now()),
  (:waiting, :book_a, 40, 'Waiting', 'not_started', NULL, NULL, now(), now()),
  (:repeat, :book_a, 40, 'Repeated number', 'not_started', NULL, NULL,
   now() + interval '1 second', now()),
  (:unnumbered, :book_a, NULL, 'Unnumbered', 'complete', NULL, NULL, now(), now()),
  (:ben_lesson, :ben_book, 1, 'First', 'not_started', NULL, NULL, now(), now());
UPDATE curricula SET end_date = '2030-06-01' WHERE id = :book_b;
UPDATE lessons SET expected_duration_minutes = 30 WHERE id = :done;
UPDATE lessons SET expected_duration_minutes = -5 WHERE id = :started;
INSERT INTO school_days (id, school_year_id, date, status, created_at, updated_at)
  VALUES (:day, :now, current_date - 3, 'instructional', now(), now());
INSERT INTO assessments (id, student_id, subject_id, course_id, curriculum_id, lesson_id,
  name, date, type, points_earned, points_possible, created_at, updated_at) VALUES
  (:by_lesson, :ann, :math, :math_a, :book_a, :done, 'L', current_date, 'quiz', 9, 10, now(), now()),
  (:by_course, :ann, :math, :math_a, NULL, NULL, 'C', current_date, 'quiz', 8, 10, now(), now()),
  (:by_book, :ann, :math, :past_math, :past_book, NULL, 'B', '2001-09-01', 'test', 7, 10,
   now(), now()),
  (:unlinked, :ann, :math, NULL, NULL, NULL, 'U', current_date, 'test', 1, 1, now(), now());
INSERT INTO instruction_records (id, school_day_id, subject_id, course_id, duration_minutes,
  completed, created_at, updated_at)
  VALUES (:record, :day, :math, :no_book, 25, true, now(), now());
"""


def _alembic(url: str, revision: str) -> None:
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", revision],
        cwd=BACKEND,
        env={**os.environ, "DATABASE_URL": url},
        check=True,
        capture_output=True,
    )


@pytest.fixture(scope="module")
def upgraded():
    name = f"kayledex_migration_{uuid.uuid4().hex[:8]}"
    admin = create_engine(settings.database_url, isolation_level="AUTOCOMMIT")
    url = make_url(settings.database_url).set(database=name).render_as_string(hide_password=False)
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    engine = create_engine(url)
    try:
        _alembic(url, BEFORE)
        with engine.begin() as conn:
            for statement in SEED.split(";\n"):
                if statement.strip():
                    conn.execute(text(statement), IDS)
        _alembic(url, AFTER)
        with engine.connect() as conn:
            yield conn
    finally:
        engine.dispose()
        with admin.connect() as conn:
            conn.execute(text(f'DROP DATABASE "{name}" WITH (FORCE)'))
        admin.dispose()


def _all(conn, query: str) -> list[tuple]:
    return [tuple(row) for row in conn.execute(text(query), IDS)]


def test_library_holds_one_entry_for_each_curriculum(upgraded):
    names = _all(upgraded, "SELECT lower(trim(name)), tracking FROM curricula ORDER BY 1, 2")

    assert names == [
        ("book one", "lessons"),  # shared by both students
        ("book two", "lessons"),
        ("drills", "lessons"),
        ("math 2", "open"),  # holds the work recorded against the course itself
        ("math games", "open"),
    ]


def test_each_course_and_curriculum_is_an_enrollment(upgraded):
    rows = _all(
        upgraded,
        "SELECT course_title, trim(name), status, started_date = (CASE course_title "
        "WHEN 'Math 1' THEN started_date ELSE current_date - 30 END) "
        "FROM enrollments ORDER BY course_title, started_date, 2",
    )

    assert [row[:3] for row in rows] == [
        ("Math 1", "Book One", "paused"),
        ("Math 1", "book one", "active"),
        ("Math 2", "Book Two", "active"),
        ("Math 2", "Drills", "active"),
        ("Math 2", "Math 2", "active"),
        ("Math Games", "Math Games", "active"),
    ]
    assert all(row[3] for row in rows)


def test_lessons_keep_their_numbers_status_and_notes(upgraded):
    rows = _all(
        upgraded,
        "SELECT l.number, l.name, l.notes, p.status, p.completed_date = current_date - 3 "
        "FROM enrollment_lessons l "
        "JOIN enrollments e ON e.id = l.enrollment_id AND e.name = 'Book Two' "
        "LEFT JOIN lesson_progress p ON p.enrollment_id = e.id AND p.number = l.number "
        "ORDER BY l.number",
    )

    assert rows == [
        (38, "Done", "Kept note", "completed", True),
        (39, "Started", None, "in_progress", None),
        (40, "Waiting", None, None, None),
        (41, "Repeated number", None, None, None),
        (42, "Unnumbered", None, "completed", None),
    ]


def test_a_planned_end_date_and_an_unusable_duration(upgraded):
    end_dates = _all(
        upgraded,
        "SELECT name, planned_end_date::text FROM enrollments "
        "WHERE planned_end_date IS NOT NULL",
    )
    minutes = _all(
        upgraded,
        "SELECT estimated_minutes FROM enrollment_lessons WHERE number IN (38, 39) "
        "ORDER BY number",
    )

    assert end_dates == [("Drills", "2030-06-01")]
    assert minutes == [(30,), (None,)]


def test_assessments_and_activities_move_to_the_enrollment(upgraded):
    rows = _all(
        upgraded,
        "SELECT a.name, e.name, a.lesson_number, a.points_earned FROM assessments a "
        "LEFT JOIN enrollments e ON e.id = a.enrollment_id ORDER BY a.name",
    )
    records = _all(
        upgraded,
        "SELECT e.name, r.duration_minutes FROM instruction_records r "
        "JOIN enrollments e ON e.id = r.enrollment_id",
    )
    days = _all(upgraded, "SELECT student_id::text = :ann FROM school_days")

    assert rows == [
        ("B", "Book One", None, 7),
        ("C", "Math 2", None, 8),
        ("L", "Book Two", 38, 9),
        ("U", None, None, 1),
    ]
    assert records == [("Math Games", 25)]
    assert days == [(True,)]
