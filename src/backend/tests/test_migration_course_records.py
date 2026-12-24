"""Upgrades enrollments of the previous schema, keeping them as they are."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import text

from tests.migrations import upgraded_database

IDS = {
    name: str(uuid.uuid4())
    for name in ("family", "student", "math", "book", "enrollment", "progress")
}

SEED = """
INSERT INTO families (id, name, created_at, updated_at) VALUES (:family, 'F', now(), now());
INSERT INTO students (id, family_id, name, active, created_at, updated_at)
  VALUES (:student, :family, 'Ann', true, now(), now());
INSERT INTO subjects (id, family_id, name, active, created_at, updated_at)
  VALUES (:math, :family, 'Math', true, now(), now());
INSERT INTO curricula (id, family_id, subject_id, archived, name, tracking, created_at,
  updated_at) VALUES (:book, :family, :math, false, 'Book', 'lessons', now(), now());
INSERT INTO enrollments (id, student_id, curriculum_id, subject_id, copied_at, status, name,
  tracking, lesson_count, completed_date, created_at, updated_at)
  VALUES (:enrollment, :student, :book, :math, now(), 'completed', 'Book', 'lessons', 1,
  '2026-10-01', now(), now());
INSERT INTO lesson_progress (id, enrollment_id, number, status, completed_date, created_at,
  updated_at) VALUES (:progress, :enrollment, 1, 'completed', '2026-10-01', now(), now());
"""


@pytest.fixture(scope="module")
def upgraded():
    with upgraded_database("f6a7b8c9d0e1", "a7b8c9d0e1f2", SEED, IDS) as conn:
        yield conn


def _all(conn, query: str) -> list[tuple]:
    return [tuple(row) for row in conn.execute(text(query))]


def test_finished_work_is_kept_and_no_record_is_made(upgraded):
    enrollments = _all(
        upgraded,
        "SELECT name, status::text, completed_date::text, completion_summary, "
        "review_dismissed FROM enrollments",
    )

    assert enrollments == [("Book", "completed", "2026-10-01", None, None)]
    assert _all(upgraded, "SELECT number, status::text FROM lesson_progress") == [
        (1, "completed")
    ]
    assert _all(upgraded, "SELECT * FROM course_records") == []
    assert _all(upgraded, "SELECT * FROM subject_notes") == []
