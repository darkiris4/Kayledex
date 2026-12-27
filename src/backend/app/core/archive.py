"""Generated reports kept as files. They sit with the other stored files, so that the
backups carry them."""

from __future__ import annotations

import hashlib
import uuid
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings as app_config
from app.core.files import stored_file
from app.models import ArchivedReport, ReportKind


def archive_pdf(
    db: Session,
    *,
    student_id: uuid.UUID,
    kind: ReportKind,
    title: str,
    filename: str,
    content: bytes,
) -> ArchivedReport:
    """Writes the file and records it. Nothing is left behind if the record is not
    stored."""
    directory = Path(app_config.attachments_dir)
    directory.mkdir(parents=True, exist_ok=True)
    name = f"archive-{uuid.uuid4()}.pdf"
    path = directory / name
    path.write_bytes(content)
    report = ArchivedReport(
        student_id=student_id,
        kind=kind,
        title=title,
        filename=filename,
        storage_path=name,
        sha256=hashlib.sha256(content).hexdigest(),
    )
    try:
        db.add(report)
        db.commit()
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return report


def archived_of(student_id: uuid.UUID, db: Session) -> list[ArchivedReport]:
    """The newest first."""
    return list(
        db.scalars(
            select(ArchivedReport)
            .where(ArchivedReport.student_id == student_id)
            .order_by(ArchivedReport.created_at.desc())
        )
    )


def remove_files(names: list[str]) -> None:
    for name in names:
        path = stored_file(name)
        if path:
            path.unlink(missing_ok=True)
