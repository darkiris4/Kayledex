from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import IntegrityError

from app.api import (
    admin,
    archive,
    assessment,
    attachment,
    compliance,
    course_record,
    curriculum,
    dashboard,
    enrollment,
    export,
    family,
    grade_scale,
    graduation,
    instruction_record,
    quick_log,
    reporting_period,
    reports,
    routine,
    school_day,
    school_year,
    settings,
    student,
    subject,
)
from app.core.config import settings as app_config

app = FastAPI(title="Homeschool Recordkeeping Platform")


@app.exception_handler(IntegrityError)
def handle_integrity_error(request: Request, exc: IntegrityError) -> JSONResponse:
    return JSONResponse(
        status_code=409,
        content={
            "detail": "This action conflicts with related data — "
            "remove or reassign dependent records first."
        },
    )


app.include_router(family.router)
app.include_router(student.router)
app.include_router(school_year.router)
app.include_router(subject.router)
app.include_router(school_day.router)
app.include_router(instruction_record.router)
app.include_router(quick_log.router)
app.include_router(routine.router)
app.include_router(dashboard.router)
app.include_router(curriculum.router)
app.include_router(enrollment.router)
app.include_router(course_record.router)
app.include_router(grade_scale.router)
app.include_router(graduation.router)
app.include_router(settings.router)
app.include_router(assessment.router)
app.include_router(compliance.router)
app.include_router(reports.router)
app.include_router(reporting_period.router)
app.include_router(archive.router)
app.include_router(attachment.router)
app.include_router(export.router)
app.include_router(admin.router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/version")
def version() -> dict[str, str]:
    return {"version": app_config.kayledex_version}


STATIC_DIR = Path(__file__).resolve().parent.parent / "static"

if STATIC_DIR.exists():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{full_path:path}")
    def serve_frontend(full_path: str) -> FileResponse:
        candidate = STATIC_DIR / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(STATIC_DIR / "index.html")
