"""Upgrades grade scales and scored work from the previous schema."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import text

from tests.migrations import upgraded_database

IDS = {
    name: str(uuid.uuid4())
    for name in ("family", "student", "math", "book", "enrollment", "scale", "work")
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
  tracking, created_at, updated_at)
  VALUES (:enrollment, :student, :book, :math, now(), 'active', 'Book', 'lessons', now(), now());
INSERT INTO assessments (id, student_id, subject_id, enrollment_id, name, status, date, type,
  points_earned, points_possible, weight, created_at, updated_at)
  VALUES (:work, :student, :math, :enrollment, 'W', 'done', '2026-09-01', 'quiz', 9, 10, 2,
  now(), now());
INSERT INTO grade_scales (id, family_id, name, weighted, created_at, updated_at)
  VALUES (:scale, :family, 'Own', true, now(), now());
INSERT INTO grade_scale_bands (id, grade_scale_id, letter, min_percentage, max_percentage,
  created_at, updated_at) VALUES
  (gen_random_uuid(), :scale, 'P', 70, 100, now(), now()),
  (gen_random_uuid(), :scale, 'N', 0, 69.99, now(), now());
INSERT INTO grade_category_weights (id, grade_scale_id, category, weight_percent, created_at,
  updated_at) VALUES (gen_random_uuid(), :scale, 'test', 40, now(), now());
"""


@pytest.fixture(scope="module")
def upgraded():
    with upgraded_database("e5f6a7b8c9d0", "f6a7b8c9d0e1", SEED, IDS) as conn:
        yield conn


def _all(conn, query: str) -> list[tuple]:
    return [tuple(row) for row in conn.execute(text(query))]


def test_bands_keep_their_cutoffs_and_weighting_starts_off(upgraded):
    bands = _all(upgraded, "SELECT letter, min_percentage FROM grade_scale_bands ORDER BY 2")
    scales = _all(upgraded, "SELECT name, weighted FROM grade_scales")
    weights = _all(upgraded, "SELECT category, weight_percent FROM grade_category_weights")
    work = _all(upgraded, "SELECT points_earned, points_possible FROM assessments")

    assert bands == [("N", 0), ("P", 70)]
    assert scales == [("Own", False)]
    assert weights == [("test", 40)]
    assert work == [(9, 10)]
