from __future__ import annotations

import uuid
from datetime import date as date_type
from datetime import time

from sqlalchemy import Date, ForeignKey, Integer, String, Time, UniqueConstraint
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPKMixin


class RoutineItem(Base, UUIDPKMixin, TimestampMixin):
    """A subject a student usually does on certain days of the week. It is a suggestion:
    only logged activity records that anything happened."""

    __tablename__ = "routine_items"

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), index=True
    )
    subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), index=True
    )
    # Empty to follow whichever curriculum in the subject was used most recently.
    enrollment_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("enrollments.id", ondelete="SET NULL"), index=True, default=None
    )
    activity_description: Mapped[str | None] = mapped_column(String(1000), default=None)
    duration_minutes: Mapped[int | None] = mapped_column(Integer, default=None)
    start_time: Mapped[time | None] = mapped_column(Time, default=None)
    # Python's date.weekday(): 0=Monday ... 6=Sunday.
    weekdays: Mapped[list[int]] = mapped_column(ARRAY(Integer))
    position: Mapped[int] = mapped_column(Integer)

    subject: Mapped["Subject"] = relationship()
    enrollment: Mapped["Enrollment | None"] = relationship()


class RoutineSkip(Base, UUIDPKMixin, TimestampMixin):
    """A routine item set aside for one day."""

    __tablename__ = "routine_skips"
    __table_args__ = (UniqueConstraint("routine_item_id", "date", name="uq_routine_skip_day"),)

    routine_item_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("routine_items.id", ondelete="CASCADE")
    )
    date: Mapped[date_type] = mapped_column(Date)
