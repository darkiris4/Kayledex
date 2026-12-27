"""Gives finalised records no level and leaves them unmarked."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import text

from tests.migrations import migrate, upgraded_database
from tests.test_migration_official_records import SEED as RECORD_SEED

IDS = {
    name: str(uuid.uuid4())
    for name in (
        "family", "student", "math", "book", "enrollment", "record", "scale", "version"
    )
}

VERSION_SEED = """
INSERT INTO course_record_versions (id, course_record_id, number, finalised_at, title,
  curriculum_name, subject_name, completion_date, minutes_logged, passing_percentage,
  fingerprint, created_at, updated_at)
  VALUES (:version, :record, 1, now(), 'Math', 'Book', 'Math', '2026-10-01', 0, 60, 'x',
  now(), now())
"""


@pytest.fixture(scope="module")
def upgraded():
    with upgraded_database("f2a3b4c5d6e7", "a1c4e7f20b35", RECORD_SEED, IDS) as conn:
        url = conn.engine.url.render_as_string(hide_password=False)
        conn.execute(text(VERSION_SEED), IDS)
        conn.commit()
        migrate(url, "c3e6a9b42d57")
        yield conn


def test_existing_versions_are_unmarked(upgraded):
    row = upgraded.execute(
        text("SELECT level, high_school_credit FROM course_record_versions")
    ).one()
    assert tuple(row) == (None, False)
    assert upgraded.execute(text("SELECT transcript_year FROM course_records")).scalar() is None
