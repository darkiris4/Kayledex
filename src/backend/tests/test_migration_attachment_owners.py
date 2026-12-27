"""Upgrades attachments linked by type and id to one owner key each."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import text

from tests.migrations import upgraded_database

IDS = {
    name: str(uuid.uuid4())
    for name in (
        "family",
        "student",
        "math",
        "book",
        "enrollment",
        "day",
        "record",
        "assignment",
        "note",
        "gone",
        "a1",
        "a2",
        "a3",
        "a4",
        "a5",
    )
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
  tracking, lesson_count, created_at, updated_at)
  VALUES (:enrollment, :student, :book, :math, now(), 'active', 'Book', 'lessons', 1,
  now(), now());
INSERT INTO school_days (id, student_id, date, status, created_at, updated_at)
  VALUES (:day, :student, '2026-10-01', 'instructional', now(), now());
INSERT INTO instruction_records (id, school_day_id, subject_id, completed, created_at,
  updated_at) VALUES (:record, :day, :math, true, now(), now());
INSERT INTO assessments (id, student_id, subject_id, enrollment_id, name, status, date, type,
  created_at, updated_at) VALUES (:assignment, :student, :math, :enrollment, 'W', 'done',
  '2026-10-01', 'assignment', now(), now());
INSERT INTO subject_notes (id, student_id, subject_id, date, text, created_at, updated_at)
  VALUES (:note, :student, :math, '2026-10-01', 'N', now(), now());
INSERT INTO attachments (id, filename, storage_path, content_type, associated_type,
  associated_id, created_at, updated_at) VALUES
  (:a1, 'record', '1.png', 'image/png', 'instruction_record', :record, now(), now()),
  (:a2, 'work', '2.png', 'image/png', 'assessment', :assignment, now(), now()),
  (:a3, 'note', '3.png', 'image/png', 'subject_note', :note, now(), now()),
  (:a4, 'orphan', '4.png', 'image/png', 'assessment', :gone, now(), now()),
  (:a5, 'mistyped', '5.png', 'image/png', 'assessment', :record, now(), now());
"""


@pytest.fixture(scope="module")
def upgraded():
    with upgraded_database("b8c9d0e1f2a3", "c9d0e1f2a3b4", SEED, IDS) as conn:
        yield conn


def test_each_attachment_keeps_its_owner_and_orphans_are_dropped(upgraded):
    rows = upgraded.execute(
        text(
            "SELECT filename, storage_path, instruction_record_id::text, assessment_id::text, "
            "subject_note_id::text FROM attachments ORDER BY filename"
        )
    )

    assert [tuple(row) for row in rows] == [
        ("note", "3.png", None, None, IDS["note"]),
        ("record", "1.png", IDS["record"], None, None),
        ("work", "2.png", None, IDS["assignment"], None),
    ]
