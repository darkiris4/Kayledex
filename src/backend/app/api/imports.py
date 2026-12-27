"""Uploading an export to add its family to this installation."""

from __future__ import annotations

import tempfile
import uuid
from dataclasses import asdict
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.config import settings as app_config
from app.core.db import get_db
from app.core.importer import ImportRefused, import_export

router = APIRouter(prefix="/api/import", tags=["import"])

# Types a page of another site cannot send without the browser asking first.
_CONTENT_TYPES = {"application/zip", "application/json", "application/octet-stream"}


class ImportSummary(BaseModel):
    family_name: str
    # Empty after a preview, which stores nothing.
    family_id: uuid.UUID | None
    student_ids: list[uuid.UUID]
    students: list[str]
    counts: dict[str, int]
    warnings: list[str]
    # A family of the same name is already here. The import adds another.
    name_in_use: bool


async def _receive(request: Request, target: Path) -> None:
    """Writes the request body to the file, stopping as soon as it is too large."""
    if request.headers.get("content-type", "").partition(";")[0].strip() not in _CONTENT_TYPES:
        raise HTTPException(415, "Send the export file as the body of the request.")
    limit = app_config.import_max_mb * 1024 * 1024
    received = 0
    with target.open("wb") as out:
        async for chunk in request.stream():
            received += len(chunk)
            if received > limit:
                raise HTTPException(
                    413,
                    f"The file is larger than {app_config.import_max_mb} MB. "
                    "Raise IMPORT_MAX_MB on the server to import it.",
                )
            out.write(chunk)


async def _run(request: Request, db: Session, preview: bool) -> ImportSummary:
    with tempfile.TemporaryDirectory() as directory:
        upload = Path(directory) / "upload"
        await _receive(request, upload)
        try:
            result = await run_in_threadpool(import_export, upload, db, preview=preview)
        except ImportRefused as error:
            raise HTTPException(422, str(error)) from error
    return ImportSummary(**asdict(result))


@router.post("/preview", response_model=ImportSummary)
async def preview_import(request: Request, db: Session = Depends(get_db)):
    """What the file holds, checked as an import would check it. Nothing is stored."""
    return await _run(request, db, preview=True)


@router.post("", response_model=ImportSummary, status_code=201)
async def create_import(request: Request, db: Session = Depends(get_db)):
    """Adds the export's family as a new family. Records already here are not touched."""
    return await _run(request, db, preview=False)
