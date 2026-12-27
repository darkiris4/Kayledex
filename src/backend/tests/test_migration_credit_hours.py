"""Gives existing families 120 hours per credit and no reporting period."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import text

from tests.migrations import upgraded_database

IDS = {name: str(uuid.uuid4()) for name in ("family", "settings")}

SEED = """
INSERT INTO families (id, name, created_at, updated_at) VALUES (:family, 'F', now(), now());
INSERT INTO settings (id, family_id, time_tracking_mode, curriculum_tracking_enabled,
  created_at, updated_at) VALUES (:settings, :family, 'duration', true, now(), now());
"""


@pytest.fixture(scope="module")
def upgraded():
    with upgraded_database("a1c4e7f20b35", "b2d5f8a31c46", SEED, IDS) as conn:
        yield conn


def test_the_default_is_applied_and_nothing_is_created(upgraded):
    assert upgraded.execute(text("SELECT hours_per_credit FROM settings")).scalar() == 120
    assert upgraded.execute(text("SELECT count(*) FROM reporting_periods")).scalar() == 0
    kinds = upgraded.execute(text("SELECT unnest(enum_range(NULL::report_kind))::text"))
    assert [row[0] for row in kinds] == ["report_card", "transcript", "progress"]
