"""Reports where the database and the attachments directory disagree: rows that name a
file which is not there, and files that no row names. Nothing is changed.

    python -m app.core.orphans
"""

from __future__ import annotations

from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings as app_config
from app.core.db import SessionLocal
from app.core.files import stored_file
from app.models import ArchivedReport, Attachment, Settings, Student


def _named_files(db: Session) -> list[tuple[str, str]]:
    """Every stored file a row points at, with a description of the row."""
    named = [
        (path, f"attachment {name!r} ({row_id})")
        for row_id, name, path in db.execute(
            select(Attachment.id, Attachment.filename, Attachment.storage_path)
        )
    ]
    named += [
        (path, f"photo of student {row_id}")
        for row_id, path in db.execute(select(Student.id, Student.photo_path))
        if path
    ]
    named += [
        (path, f"report logo of family {row_id}")
        for row_id, path in db.execute(
            select(Settings.family_id, Settings.report_branding_logo_path)
        )
        if path
    ]
    named += [
        (path, f"archived report {title!r} ({row_id})")
        for row_id, title, path in db.execute(
            select(ArchivedReport.id, ArchivedReport.title, ArchivedReport.storage_path)
        )
    ]
    return named


def find_orphans(db: Session) -> tuple[list[tuple[str, str]], list[str]]:
    """The rows without a file, as (file name, description), and the files without a
    row, as paths within the attachments directory."""
    named = _named_files(db)
    rows = sorted((path, what) for path, what in named if stored_file(path) is None)

    root = Path(app_config.attachments_dir)
    known = {path for path, _ in named} | {".gitkeep"}
    files = []
    if root.is_dir():
        files = sorted(
            entry.relative_to(root).as_posix()
            for entry in root.rglob("*")
            if not entry.is_dir() and entry.relative_to(root).as_posix() not in known
        )
    return rows, files


def main() -> None:
    with SessionLocal() as db:
        rows, files = find_orphans(db)
    print(f"Rows with no file: {len(rows)}")
    for path, what in rows:
        print(f"  {path}  {what}")
    print(f"Files with no row: {len(files)}")
    for path in files:
        print(f"  {path}")


if __name__ == "__main__":
    main()
