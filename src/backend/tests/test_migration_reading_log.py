"""Adds an empty reading log and leaves existing records as they were."""

from __future__ import annotations

import pytest
from sqlalchemy import text

from tests.migrations import upgraded_database
from tests.test_migration_credit_hours import IDS, SEED


@pytest.fixture(scope="module")
def upgraded():
    with upgraded_database("a1c4e7f20b35", "a7c0e3f86b91", SEED, IDS) as conn:
        yield conn


def test_the_reading_log_starts_empty(upgraded):
    assert upgraded.execute(text("SELECT count(*) FROM reading_log_entries")).scalar() == 0
    assert upgraded.execute(text("SELECT count(*) FROM families")).scalar() == 1
