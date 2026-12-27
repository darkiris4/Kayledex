"""Removal of attached files. Deleting an activity, assignment or note cascades to its
attachment rows in the database, which leaves their files for the app to remove."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import ColumnElement, or_, select
from sqlalchemy.orm import Session

from app.core.files import stored_file
from app.models import Attachment


@contextmanager
def removing_attachment_files(db: Session, *matching: ColumnElement[bool]) -> Iterator[None]:
    """Commits the deletions made inside the block, then removes the files of the
    attachments matching any of the conditions. The conditions have to cover every
    attachment the deletions take with them. No file is removed if the commit fails."""
    names = db.scalars(select(Attachment.storage_path).where(or_(*matching))).all()
    yield
    db.commit()
    for name in names:
        path = stored_file(name)
        if path:
            path.unlink(missing_ok=True)
