from __future__ import annotations

import uuid
from datetime import date

from sqlalchemy import Date, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPKMixin


class ReadingLogEntry(Base, UUIDPKMixin, TimestampMixin):
    """A book a student has read or is reading. It is a list kept for its own sake: it
    adds no hours, attendance or progress."""

    __tablename__ = "reading_log_entries"

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(300))
    author: Mapped[str | None] = mapped_column(String(200), default=None)
    started_date: Mapped[date | None] = mapped_column(Date, default=None)
    # Empty while the book is being read.
    finished_date: Mapped[date | None] = mapped_column(Date, default=None)
    notes: Mapped[str | None] = mapped_column(String(2000), default=None)
