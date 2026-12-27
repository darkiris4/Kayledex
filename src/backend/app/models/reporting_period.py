from __future__ import annotations

import uuid
from datetime import date

from sqlalchemy import Date, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPKMixin


class ReportingPeriod(Base, UUIDPKMixin, TimestampMixin):
    """A named range of dates to report on, for one student or for the whole family. It
    owns no work and need not lie within a school year."""

    __tablename__ = "reporting_periods"

    family_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("families.id"), index=True)
    # Empty where the period applies to every student.
    student_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), index=True, default=None
    )
    name: Mapped[str] = mapped_column(String(100))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
