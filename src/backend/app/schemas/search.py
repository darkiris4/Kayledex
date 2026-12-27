from __future__ import annotations

import uuid
from datetime import date as date_type

from pydantic import BaseModel


class SearchHit(BaseModel):
    id: uuid.UUID
    title: str
    text: str | None = None
    subject: str | None = None
    date: date_type | None = None
    # Empty for a curriculum in the library that no student has started.
    student_id: uuid.UUID | None = None
    student_name: str | None = None
    # The curriculum page the record is on.
    enrollment_id: uuid.UUID | None = None


class SearchGroup(BaseModel):
    kind: str
    results: list[SearchHit]
    # There are more than are listed.
    more: bool


class SearchResults(BaseModel):
    groups: list[SearchGroup]
