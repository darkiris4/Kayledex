from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.archive import ReportKind


class ArchiveRequest(BaseModel):
    student_id: uuid.UUID
    kind: ReportKind
    # The year of a report card.
    school_year_id: uuid.UUID | None = None
    # The period of a progress report.
    reporting_period_id: uuid.UUID | None = None
    # What a transcript carries besides its courses.
    signature: bool = False
    descriptions: bool = False


class ArchivedReportRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    student_id: uuid.UUID
    kind: ReportKind
    title: str
    filename: str
    sha256: str
    created_at: datetime
