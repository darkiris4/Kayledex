"""Reports kept as PDF files, with the date they were made and a hash of each."""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.reports import REPORTS_BY_SLUG, render_report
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
    if payload.kind != ReportKind.report_card:
        raise HTTPException(422, "This report cannot be archived")
    year = db.get(SchoolYear, payload.school_year_id) if payload.school_year_id else None
    if not year or year.student_id != payload.student_id:
        raise HTTPException(404, "School year not found")
    spec = REPORTS_BY_SLUG["report-card"]
    content, filename = render_report(spec, year, "pdf", db)
    return archive_pdf(
        db,
        student_id=payload.student_id,
        kind=payload.kind,
        title=f"{spec.title}, {year.name}",
        filename=filename,
        content=content,
    )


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
