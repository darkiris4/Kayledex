from __future__ import annotations

import enum
import uuid

from sqlalchemy import Enum, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPKMixin


class ReportKind(str, enum.Enum):
    """The reports of which a generated PDF can be kept."""

    report_card = "report_card"
    transcript = "transcript"
    progress = "progress"


class ArchivedReport(Base, UUIDPKMixin, TimestampMixin):
    """A generated report kept as it was, with a hash of the file. `created_at` is when
    it was generated."""

    __tablename__ = "archived_reports"

    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("students.id"), index=True)
    kind: Mapped[ReportKind] = mapped_column(Enum(ReportKind, name="report_kind"))
    title: Mapped[str] = mapped_column(String(200))
    filename: Mapped[str] = mapped_column(String(255))
    storage_path: Mapped[str] = mapped_column(String(500))
    sha256: Mapped[str] = mapped_column(String(64))
