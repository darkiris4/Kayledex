"""Adds official records and the archive to an installation with a grade scale and a
course record, changing neither."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import text

from tests.migrations import upgraded_database

IDS = {
    name: str(uuid.uuid4())
    for name in ("family", "student", "math", "book", "enrollment", "record", "scale")
}

SEED = """
INSERT INTO families (id, name, created_at, updated_at) VALUES (:family, 'F', now(), now());
INSERT INTO students (id, family_id, name, active, created_at, updated_at)
  VALUES (:student, :family, 'Ann', true, now(), now());
INSERT INTO subjects (id, family_id, name, active, created_at, updated_at)
  VALUES (:math, :family, 'Math', true, now(), now());
INSERT INTO grade_scales (id, family_id, name, weighted, created_at, updated_at)
  VALUES (:scale, :family, 'Own', false, now(), now());
INSERT INTO curricula (id, family_id, subject_id, archived, name, tracking, created_at,
  updated_at) VALUES (:book, :family, :math, false, 'Book', 'lessons', now(), now());
INSERT INTO enrollments (id, student_id, curriculum_id, subject_id, copied_at, status, name,
  tracking, lesson_count, completed_date, created_at, updated_at)
  VALUES (:enrollment, :student, :book, :math, now(), 'completed', 'Book', 'lessons', 1,
  '2026-10-01', now(), now());
INSERT INTO course_records (id, student_id, enrollment_id, subject_id, title,
  completion_date, created_at, updated_at)
  VALUES (:record, :student, :enrollment, :math, 'Math', '2026-10-01', now(), now());
"""


@pytest.fixture(scope="module")
def upgraded():
    with upgraded_database("f2a3b4c5d6e7", "a1c4e7f20b35", SEED, IDS) as conn:
        yield conn


def _all(conn, query: str) -> list[tuple]:
    return [tuple(row) for row in conn.execute(text(query))]


def test_records_stay_lightweight_and_scales_pass_at_sixty(upgraded):
    assert _all(upgraded, "SELECT title FROM course_records") == [("Math",)]
    assert _all(upgraded, "SELECT * FROM course_record_versions") == []
    assert _all(upgraded, "SELECT * FROM archived_reports") == []
    assert _all(upgraded, "SELECT name, passing_percentage::float FROM grade_scales") == [
        ("Own", 60.0)
    ]
