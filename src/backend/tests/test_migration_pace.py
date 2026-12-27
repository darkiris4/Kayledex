"""Sets no target date and shows pace for an existing family."""

from __future__ import annotations

import pytest
from sqlalchemy import text

from tests.migrations import upgraded_database
from tests.test_migration_credit_hours import IDS, SEED


@pytest.fixture(scope="module")
def upgraded():
    with upgraded_database("a1c4e7f20b35", "e5a8c1d64f79", SEED, IDS) as conn:
        yield conn


def test_pace_is_shown_and_no_target_is_set(upgraded):
    assert upgraded.execute(text("SELECT pace_shown FROM settings")).scalar() is True
    count = "SELECT count(*) FROM enrollments WHERE target_date IS NOT NULL"
    assert upgraded.execute(text(count)).scalar() == 0
