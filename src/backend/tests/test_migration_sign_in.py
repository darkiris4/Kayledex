"""Leaves an existing installation with sign-in off and its records as they were."""

from __future__ import annotations

import pytest
from sqlalchemy import text

from tests.migrations import upgraded_database
from tests.test_migration_credit_hours import IDS, SEED


@pytest.fixture(scope="module")
def upgraded():
    with upgraded_database("a1c4e7f20b35", "f6b9d2e75a80", SEED, IDS) as conn:
        yield conn


def test_sign_in_is_off_and_nothing_is_lost(upgraded):
    for table in ("sign_in", "sign_in_sessions"):
        assert upgraded.execute(text(f"SELECT count(*) FROM {table}")).scalar() == 0
    assert upgraded.execute(text("SELECT count(*) FROM families")).scalar() == 1
