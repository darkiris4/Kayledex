"""Adds the routine tables beside the data of the previous schema."""

from __future__ import annotations

import uuid

from sqlalchemy import text

from tests.migrations import upgraded_database

IDS = {name: str(uuid.uuid4()) for name in ("family", "student")}

SEED = """
INSERT INTO families (id, name, created_at, updated_at) VALUES (:family, 'F', now(), now());
INSERT INTO students (id, family_id, name, active, created_at, updated_at)
  VALUES (:student, :family, 'Ann', true, now(), now());
"""


def test_students_are_kept_and_start_without_a_routine():
    with upgraded_database("d0e1f2a3b4c5", "e1f2a3b4c5d6", SEED, IDS) as conn:
        assert conn.execute(text("SELECT name FROM students")).scalar() == "Ann"
        assert conn.execute(text("SELECT count(*) FROM routine_items")).scalar() == 0
