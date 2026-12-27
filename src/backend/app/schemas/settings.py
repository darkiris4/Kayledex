from __future__ import annotations

import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.settings import PartialDayCount, TimeTrackingMode


class SettingsUpdate(BaseModel):
    time_tracking_mode: TimeTrackingMode | None = None
    curriculum_tracking_enabled: bool | None = None
    partial_day_count: PartialDayCount | None = None
    active_grade_scale_id: uuid.UUID | None = None
    pace_shown: bool | None = None
    hours_per_credit: int | None = Field(default=None, ge=1, le=1000)
    report_branding_logo_path: str | None = None
    report_branding_enabled: bool | None = None
    report_footer_text: str | None = None
    parent_educator_name: str | None = None
    calendar_status_colors: dict[str, str] | None = None


class SettingsRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    family_id: uuid.UUID
    time_tracking_mode: TimeTrackingMode
    curriculum_tracking_enabled: bool
    partial_day_count: PartialDayCount
    active_grade_scale_id: uuid.UUID | None
    hours_per_credit: int
    pace_shown: bool
    report_branding_logo_path: str | None
    report_branding_enabled: bool
    report_footer_text: str | None
    parent_educator_name: str | None
    calendar_status_colors: dict[str, str] | None
