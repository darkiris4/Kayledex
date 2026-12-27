"""Partial updates of a row from a request body."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from app.models.base import Base


def changes_to(row: Base, payload: BaseModel) -> dict[str, Any]:
    """The fields sent that can be stored. A null for a column that requires a value
    leaves it as it is."""
    columns = row.__table__.columns
    return {
        key: value
        for key, value in payload.model_dump(exclude_unset=True).items()
        if value is not None or columns[key].nullable
    }
