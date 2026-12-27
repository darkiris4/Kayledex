"""Adds the graduation plan without creating one."""

from __future__ import annotations

import pytest
from sqlalchemy import text

from tests.migrations import upgraded_database

SEED = """
INSERT INTO families (id, name, created_at, updated_at)
  VALUES (gen_random_uuid(), 'F', now(), now())
"""


@pytest.fixture(scope="module")
def upgraded():
    with upgraded_database("c3e6a9b42d57", "d4f7b0c53e68", SEED, {}) as conn:
        yield conn


@pytest.mark.parametrize("table", ["graduation_categories", "graduation_category_subjects"])
def test_the_tables_start_empty(upgraded, table):
    assert upgraded.execute(text(f"SELECT count(*) FROM {table}")).scalar() == 0
