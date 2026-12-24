"""Upgrades a database holding assessments in the previous schema, including ones
recorded without an enrollment, in a database of its own."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import text

from tests.migrations import upgraded_database

BEFORE = "d4e5f6a7b8c9"

IDS = {
    name: str(uuid.uuid4())
    for name in (
        "family", "ann", "ben", "math", "art", "book", "enrollment",
        "linked", "mismatched", "loose_early", "loose_late", "loose_ben",
    )
}

SEED = """
INSERT INTO families (id, name, created_at, updated_at) VALUES (:family, 'F', now(), now());
INSERT INTO students (id, family_id, name, active, created_at, updated_at) VALUES
  (:ann, :family, 'Ann', true, now(), now()), (:ben, :family, 'Ben', true, now(), now());
INSERT INTO subjects (id, family_id, name, active, created_at, updated_at) VALUES
  (:math, :family, 'Math', true, now(), now()), (:art, :family, 'Art', true, now(), now());
INSERT INTO curricula (id, family_id, subject_id, archived, name, tracking, created_at,
  updated_at) VALUES (:book, :family, :math, false, 'Book', 'lessons', now(), now());
INSERT INTO enrollments (id, student_id, curriculum_id, subject_id, copied_at, status, name,
  tracking, created_at, updated_at)
  VALUES (:enrollment, :ann, :book, :math, now(), 'active', 'Book', 'lessons', now(), now());
INSERT INTO assessments (id, student_id, subject_id, enrollment_id, lesson_number, name, date,
  type, points_earned, points_possible, weight, notes, created_at, updated_at) VALUES
  (:linked, :ann, :math, :enrollment, 3, 'Linked', '2026-09-01', 'quiz', 9, 10, 2, 'Kept',
   now(), now()),
  (:mismatched, :ann, :art, :enrollment, NULL, 'Mismatched', '2026-09-02', 'test', NULL, NULL,
   NULL, NULL, now(), now()),
  (:loose_early, :ann, :art, NULL, NULL, 'Early', '2026-09-03', 'project', 4, 5, NULL, NULL,
   now(), now()),
  (:loose_late, :ann, :art, NULL, NULL, 'Late', '2026-09-20', 'project', 5, 5, NULL, NULL,
   now(), now()),
  (:loose_ben, :ben, :art, NULL, NULL, 'Ben', '2026-09-05', 'oral', 1, 2, NULL, NULL,
   now(), now());
"""


@pytest.fixture(scope="module")
def upgraded():
    with upgraded_database(BEFORE, "e5f6a7b8c9d0", SEED, IDS) as conn:
        yield conn


def _all(conn, query: str) -> list[tuple]:
    return [tuple(row) for row in conn.execute(text(query), IDS)]


def test_assessments_become_done_assignments(upgraded):
    rows = _all(
        upgraded,
        "SELECT a.name, a.status, a.date::text, e.name, s.name, a.points_earned, a.notes "
        "FROM assessments a JOIN enrollments e ON e.id = a.enrollment_id "
        "JOIN subjects s ON s.id = a.subject_id ORDER BY a.date",
    )

    assert rows == [
        ("Linked", "done", "2026-09-01", "Book", "Math", 9, "Kept"),
        ("Mismatched", "done", "2026-09-02", "Book", "Math", None, None),
        ("Early", "done", "2026-09-03", "Other Art work", "Art", 4, None),
        ("Ben", "done", "2026-09-05", "Other Art work", "Art", 1, None),
        ("Late", "done", "2026-09-20", "Other Art work", "Art", 5, None),
    ]


def test_loose_work_is_held_in_an_enrollment_that_is_not_in_use(upgraded):
    held = _all(
        upgraded,
        "SELECT s.name, e.status, e.started_date, e.tracking, c.archived, h.date::text "
        "FROM enrollments e JOIN students s ON s.id = e.student_id "
        "JOIN curricula c ON c.id = e.curriculum_id "
        "JOIN enrollment_status_events h ON h.enrollment_id = e.id "
        "WHERE e.name = 'Other Art work' ORDER BY s.name",
    )
    entries = _all(upgraded, "SELECT count(*) FROM curricula WHERE name = 'Other Art work'")

    assert held == [
        ("Ann", "paused", None, "open", True, "2026-09-20"),
        ("Ben", "paused", None, "open", True, "2026-09-05"),
    ]
    assert entries == [(1,)]
