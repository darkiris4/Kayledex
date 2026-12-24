"""Data ownership (spec section 47: "a user can export their complete data and move
to another installation") and section 28's Full backup / CSV / JSON requirements.

Deliberately flat, not nested — each key is a straight list of that table's rows,
scoped to one family. A flat dump is both simpler to produce correctly and more
useful for re-import later (one table per key, same shape the database has) than a
bespoke nested document would be.
"""

import enum
import io
import json
import uuid
import zipfile
from datetime import date
from decimal import Decimal
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.api.assessment import to_read
from app.core.config import settings as app_config
from app.core.db import get_db
from app.core.grading import active_scale
from app.models import (
    Assessment,
    Attachment,
    AttachmentAssociationType,
    Base,
    ComplianceProfile,
    ComplianceRequirement,
    CourseRecord,
    Curriculum,
    CurriculumLesson,
    Enrollment,
    EnrollmentLesson,
    EnrollmentStatusEvent,
    Family,
    GradeScale,
    InstructionRecord,
    LessonProgress,
    SchoolDay,
    SchoolYear,
    Settings,
    Student,
    Subject,
    SubjectNote,
    subject_compliance_mappings,
)
from app.reports.csv_export import rows_to_csv
from app.schemas.attachment import AttachmentRead
from app.schemas.family import FamilyRead
from app.schemas.grade_scale import GradeScaleRead
from app.schemas.instruction_record import InstructionRecordRead
from app.schemas.school_day import SchoolDayRead
from app.schemas.school_year import SchoolYearRead
from app.schemas.settings import SettingsRead
from app.schemas.student import StudentRead
from app.schemas.subject import SubjectRead

router = APIRouter(prefix="/api/export", tags=["export"])


def _row(row: Base) -> dict:
    """Every stored column of a row, in the form JSON can carry."""
    values = {}
    for column in row.__table__.columns:
        value = getattr(row, column.name)
        if isinstance(value, enum.Enum):
            value = value.value
        elif isinstance(value, date):
            value = value.isoformat()
        elif isinstance(value, uuid.UUID):
            value = str(value)
        elif isinstance(value, Decimal):
            value = float(value)
        values[column.name] = value
    return values


def _family_attachments(
    instruction_record_ids: list[uuid.UUID], assessment_ids: list[uuid.UUID], db: Session
) -> list[Attachment]:
    if not instruction_record_ids and not assessment_ids:
        return []
    return (
        db.query(Attachment)
        .filter(
            or_(
                and_(
                    Attachment.associated_type == AttachmentAssociationType.instruction_record,
                    Attachment.associated_id.in_(instruction_record_ids),
                ),
                and_(
                    Attachment.associated_type == AttachmentAssociationType.assessment,
                    Attachment.associated_id.in_(assessment_ids),
                ),
            )
        )
        .all()
    )


def _requirement_mappings(subject_ids: list[uuid.UUID], db: Session) -> list[dict]:
    """Which state requirements each subject was mapped to. Requirements are seeded
    reference data whose ids differ between installations, so each mapping also names
    its requirement and profile."""
    mapping = subject_compliance_mappings.c
    rows = db.execute(
        select(mapping.subject_id, ComplianceRequirement, ComplianceProfile)
        .join(ComplianceRequirement, ComplianceRequirement.id == mapping.compliance_requirement_id)
        .join(ComplianceProfile, ComplianceProfile.id == ComplianceRequirement.profile_id)
        .where(mapping.subject_id.in_(subject_ids))
        .order_by(mapping.subject_id, ComplianceRequirement.label)
    ).all()
    return [
        {
            "subject_id": str(subject_id),
            "compliance_requirement_id": str(requirement.id),
            "state_code": profile.state_code,
            "profile_version": profile.version,
            "requirement_type": requirement.type.value,
            "requirement_label": requirement.label,
        }
        for subject_id, requirement, profile in rows
    ]


def _family_scoped_data(family_id: uuid.UUID, db: Session) -> tuple[dict, list[Attachment]]:
    family = db.get(Family, family_id)
    if not family:
        raise HTTPException(404, "Family not found")

    students = db.query(Student).filter(Student.family_id == family_id).all()
    student_ids = [s.id for s in students]

    school_years = db.query(SchoolYear).filter(SchoolYear.student_id.in_(student_ids)).all()
    school_year_ids = [y.id for y in school_years]

    subjects = db.query(Subject).filter(Subject.family_id == family_id).all()

    curricula = db.query(Curriculum).filter(Curriculum.family_id == family_id).all()
    curriculum_lessons = (
        db.query(CurriculumLesson)
        .filter(CurriculumLesson.curriculum_id.in_([c.id for c in curricula]))
        .order_by(CurriculumLesson.curriculum_id, CurriculumLesson.number)
        .all()
    )

    enrollments = db.query(Enrollment).filter(Enrollment.student_id.in_(student_ids)).all()
    enrollment_ids = [e.id for e in enrollments]

    def of_enrollments(model):
        return db.query(model).filter(model.enrollment_id.in_(enrollment_ids)).all()

    school_days = db.query(SchoolDay).filter(SchoolDay.student_id.in_(student_ids)).all()
    school_day_ids = [d.id for d in school_days]

    instruction_records = (
        db.query(InstructionRecord).filter(InstructionRecord.school_day_id.in_(school_day_ids)).all()
    )

    assessments = db.query(Assessment).filter(Assessment.student_id.in_(student_ids)).all()
    assessment_ids = [a.id for a in assessments]

    grade_scales = db.query(GradeScale).filter(GradeScale.family_id == family_id).all()
    settings = db.query(Settings).filter(Settings.family_id == family_id).first()

    attachments = _family_attachments(
        [r.id for r in instruction_records], assessment_ids, db
    )

    scales = {student_id: active_scale(student_id, db) for student_id in student_ids}

    data = {
        "family": FamilyRead.model_validate(family).model_dump(mode="json"),
        "students": [StudentRead.model_validate(s).model_dump(mode="json") for s in students],
        "school_years": [SchoolYearRead.model_validate(y).model_dump(mode="json") for y in school_years],
        "subjects": [SubjectRead.model_validate(s).model_dump(mode="json") for s in subjects],
        "subject_requirement_mappings": _requirement_mappings([s.id for s in subjects], db),
        "curricula": [_row(c) for c in curricula],
        "curriculum_lessons": [_row(l) for l in curriculum_lessons],
        "enrollments": [_row(e) for e in enrollments],
        "enrollment_lessons": [_row(l) for l in of_enrollments(EnrollmentLesson)],
        "lesson_progress": [_row(p) for p in of_enrollments(LessonProgress)],
        "enrollment_status_events": [_row(e) for e in of_enrollments(EnrollmentStatusEvent)],
        "course_records": [
            _row(r)
            for r in db.query(CourseRecord).filter(CourseRecord.student_id.in_(student_ids)).all()
        ],
        "subject_notes": [
            _row(n)
            for n in db.query(SubjectNote).filter(SubjectNote.student_id.in_(student_ids)).all()
        ],
        "school_days": [SchoolDayRead.model_validate(d).model_dump(mode="json") for d in school_days],
        "instruction_records": [
            InstructionRecordRead.model_validate(r).model_dump(mode="json") for r in instruction_records
        ],
        "assessments": [
            to_read(a, scales[a.student_id]).model_dump(mode="json") for a in assessments
        ],
        "grade_scales": [GradeScaleRead.model_validate(g).model_dump(mode="json") for g in grade_scales],
        "settings": SettingsRead.model_validate(settings).model_dump(mode="json") if settings else None,
        "attachments": [AttachmentRead.model_validate(a).model_dump(mode="json") for a in attachments],
    }
    return data, attachments


@router.get("/json")
def export_json(family_id: uuid.UUID, db: Session = Depends(get_db)):
    data, _ = _family_scoped_data(family_id, db)
    return Response(
        content=json.dumps(data, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="homeschool-export.json"'},
    )


CSV_ENTITIES = {
    "subjects",
    "students",
    "school_years",
    "curricula",
    "enrollments",
    "lesson_progress",
    "course_records",
    "subject_notes",
    "assessments",
    "instruction_records",
    "school_days",
}


@router.get("/csv/{entity}")
def export_csv(entity: str, family_id: uuid.UUID, db: Session = Depends(get_db)):
    if entity not in CSV_ENTITIES:
        raise HTTPException(404, f"Unknown export entity: {entity}")
    data, _ = _family_scoped_data(family_id, db)
    rows = data[entity]
    return Response(
        content=rows_to_csv(rows),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{entity}.csv"'},
    )


def _stored_file(name: str | None) -> Path | None:
    """The file of that name, if there is one inside the attachments directory. The
    logo's name can be set through the API, so it is not trusted to stay inside."""
    if not name:
        return None
    root = Path(app_config.attachments_dir).resolve()
    path = (root / name).resolve()
    return path if path.is_relative_to(root) and path.is_file() else None


@router.get("/backup")
def export_backup(family_id: uuid.UUID, db: Session = Depends(get_db)):
    """The genuinely complete export: the same structured data as /json, plus the real
    bytes of every attachment, student photo and report logo, in one archive. /json
    alone can't be a real backup vehicle — it only carries what the files are called,
    never the files themselves. Photos and the logo are stored in the archive under the
    names data.json gives them.
    """
    data, attachments = _family_scoped_data(family_id, db)

    images = [
        ("student_photos", student["photo_path"]) for student in data["students"]
    ]
    if data["settings"]:
        images.append(("report_logo", data["settings"]["report_branding_logo_path"]))

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("data.json", json.dumps(data, indent=2))
        for attachment in attachments:
            file_path = Path(app_config.attachments_dir) / attachment.storage_path
            if file_path.is_file():
                zf.write(file_path, f"attachments/{attachment.id}_{attachment.filename}")
        for folder, stored_name in images:
            file_path = _stored_file(stored_name)
            if file_path:
                zf.write(file_path, f"{folder}/{stored_name}")

    return Response(
        content=buffer.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": 'attachment; filename="homeschool-backup.zip"'},
    )
