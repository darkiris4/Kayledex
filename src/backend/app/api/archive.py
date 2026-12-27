"""Reports kept as PDF files, with the date they were made and a hash of each."""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.reports import (
    REPORTS_BY_SLUG,
    period_applies,
    render_period_report,
    render_report,
    render_transcript,
)
from app.core.archive import archive_pdf, archived_of, remove_files
from app.core.db import get_db
from app.core.files import attachment_disposition, stored_file
from app.models import ArchivedReport, ReportKind, SchoolYear, Student
from app.schemas.archive import ArchivedReportRead, ArchiveRequest

router = APIRouter(prefix="/api/archived-reports", tags=["archived reports"])


def _get(report_id: uuid.UUID, db: Session) -> ArchivedReport:
    report = db.get(ArchivedReport, report_id)
    if not report:
        raise HTTPException(404, "Archived report not found")
    return report


@router.get("", response_model=list[ArchivedReportRead])
def list_archived(student_id: uuid.UUID, db: Session = Depends(get_db)):
    return archived_of(student_id, db)


@router.post("", response_model=ArchivedReportRead, status_code=201)
def create_archived(payload: ArchiveRequest, db: Session = Depends(get_db)):
    """Generates the report as it would be downloaded now and keeps the file."""
    if not db.get(Student, payload.student_id):
        raise HTTPException(404, "Student not found")
    if payload.kind == ReportKind.report_card:
        title, content, filename = _report_card(payload, db)
    elif payload.kind == ReportKind.progress:
        title, content, filename = _progress(payload, db)
    else:
        content, filename = render_transcript(
            payload.student_id, "pdf", db, payload.signature, payload.descriptions
        )
        title = "Transcript"
    return archive_pdf(
        db,
        student_id=payload.student_id,
        kind=payload.kind,
        title=title,
        filename=filename,
        content=content,
    )


def _report_card(payload: ArchiveRequest, db: Session) -> tuple[str, bytes, str]:
    year = db.get(SchoolYear, payload.school_year_id) if payload.school_year_id else None
    if not year or year.student_id != payload.student_id:
        raise HTTPException(404, "School year not found")
    spec = REPORTS_BY_SLUG["report-card"]
    content, filename = render_report(spec, year, "pdf", db)
    return f"{spec.title}, {year.name}", content, filename


def _progress(payload: ArchiveRequest, db: Session) -> tuple[str, bytes, str]:
    if not payload.reporting_period_id:
        raise HTTPException(404, "Reporting period not found")
    period = period_applies(payload.reporting_period_id, payload.student_id, db)
    content, filename = render_period_report(period, payload.student_id, "pdf", db)
    return f"Progress Report, {period.name}", content, filename


@router.get("/{report_id}/download")
def download_archived(report_id: uuid.UUID, db: Session = Depends(get_db)):
    report = _get(report_id, db)
    path = stored_file(report.storage_path)
    if not path:
        raise HTTPException(410, "File no longer exists on disk")
    name = f"{report.created_at:%Y-%m-%d}-{report.filename}"
    return FileResponse(
        path,
        media_type="application/pdf",
        headers={"Content-Disposition": attachment_disposition(name)},
    )


@router.delete("/{report_id}", status_code=204)
def delete_archived(report_id: uuid.UUID, db: Session = Depends(get_db)):
    report = _get(report_id, db)
    name = report.storage_path
    db.delete(report)
    db.commit()
    remove_files([name])
