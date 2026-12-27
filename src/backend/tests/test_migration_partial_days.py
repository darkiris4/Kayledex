"""Families of the previous schema keep counting a partial day as a full one."""

from __future__ import annotations

import uuid

from sqlalchemy import text

from tests.migrations import upgraded_database

IDS = {name: str(uuid.uuid4()) for name in ("family", "settings")}

SEED = """
INSERT INTO families (id, name, created_at, updated_at) VALUES (:family, 'F', now(), now());
INSERT INTO settings (id, family_id, time_tracking_mode, curriculum_tracking_enabled,
  report_footer_text, created_at, updated_at)
  VALUES (:settings, :family, 'duration', true, 'Kept', now(), now());
"""


def test_saved_settings_are_kept_and_count_a_full_day():
    with upgraded_database("c9d0e1f2a3b4", "d0e1f2a3b4c5", SEED, IDS) as conn:
        rows = conn.execute(
            text("SELECT report_footer_text, partial_day_count::text FROM settings")
        )
        assert [tuple(row) for row in rows] == [("Kept", "full")]
