from __future__ import annotations

import enum
import uuid

from sqlalchemy import JSON, Boolean, Enum, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPKMixin


class TimeTrackingMode(str, enum.Enum):
    duration = "duration"
    start_end = "start_end"
    disabled = "disabled"


class PartialDayCount(str, enum.Enum):
    """What a day marked partial adds to a count of school days."""

    full = "full"
    half = "half"
    none = "none"


class Settings(Base, UUIDPKMixin, TimestampMixin):
    __tablename__ = "settings"

    family_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("families.id"), unique=True)
    time_tracking_mode: Mapped[TimeTrackingMode] = mapped_column(
        Enum(TimeTrackingMode, name="time_tracking_mode"), default=TimeTrackingMode.duration
    )
    curriculum_tracking_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    partial_day_count: Mapped[PartialDayCount] = mapped_column(
        Enum(PartialDayCount, name="partial_day_count"),
        default=PartialDayCount.full,
        server_default=PartialDayCount.full.value,
    )
    # The hours that stand for one credit. Advisory: it awards and withholds nothing.
    hours_per_credit: Mapped[int] = mapped_column(default=120, server_default="120")
    # Whether curricula show the pace of recent weeks and any target date.
    pace_shown: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    active_grade_scale_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("grade_scales.id"), default=None
    )
    report_branding_logo_path: Mapped[str | None] = mapped_column(String(500), default=None)
    report_branding_enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    report_footer_text: Mapped[str | None] = mapped_column(String(500), default=None)
    parent_educator_name: Mapped[str | None] = mapped_column(String(200), default=None)
    # Maps a SchoolDayStatus value (e.g. "instructional") to a hex color string. Missing
    # keys fall back to the frontend's built-in defaults — this only stores overrides.
    calendar_status_colors: Mapped[dict[str, str] | None] = mapped_column(JSON, default=None)

    family: Mapped["Family"] = relationship(back_populates="settings")
    active_grade_scale: Mapped["GradeScale | None"] = relationship()
