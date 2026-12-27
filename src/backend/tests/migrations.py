"""Runs migrations over data written in an earlier schema, in a database of its own that
is created and dropped around the test."""

from __future__ import annotations

import os
import subprocess
import sys
import uuid
from contextlib import contextmanager
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.core.config import settings

BACKEND = Path(__file__).resolve().parent.parent


def migrate(url: str, revision: str) -> None:
    """Brings the database at the address to the revision."""
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", revision],
        cwd=BACKEND,
        env={**os.environ, "DATABASE_URL": url},
        check=True,
        capture_output=True,
    )


@contextmanager
def upgraded_database(before: str, after: str, seed: str, params: dict):
    """Migrates to `before`, runs the statements of `seed`, migrates to `after` and
    yields a connection to the result."""
    name = f"kayledex_migration_{uuid.uuid4().hex[:8]}"
    admin = create_engine(settings.database_url, isolation_level="AUTOCOMMIT")
    url = make_url(settings.database_url).set(database=name).render_as_string(hide_password=False)
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    engine = create_engine(url)
    try:
        migrate(url, before)
        with engine.begin() as conn:
            for statement in seed.split(";\n"):
                if statement.strip():
                    conn.execute(text(statement), params)
        migrate(url, after)
        with engine.connect() as conn:
            yield conn
    finally:
        engine.dispose()
        with admin.connect() as conn:
            conn.execute(text(f'DROP DATABASE "{name}" WITH (FORCE)'))
        admin.dispose()
