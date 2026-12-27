"""The exports hold what the database and the attachments directory hold."""

from __future__ import annotations

import enum
import io
import json
import uuid
import zipfile
from datetime import date, datetime, time
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import select

from app.compliance.seed import seed_all
from app.core.config import settings as app_config
from app.models import Base
from tests.helpers import PNG, curriculum, enroll, household, post, set_lesson

# Seeded reference data, the same in every installation of a version. The mappings
# name the requirements they point at.
REFERENCE_TABLES = {"compliance_profiles", "compliance_requirements"}
# The shared password and who is signed in belong to the installation, and a family's
# export does not carry credentials. Whole-server backups hold them.
INSTALLATION_TABLES = {"sign_in", "sign_in_sessions"}
# Bookkeeping of the row or of this installation, not something the family entered.
UNEXPORTED_COLUMNS = {"created_at", "updated_at"}
UNEXPORTED_BY_TABLE = {
    # The file is in the archive under its own name, and the owner's key is exported as
    # associated_type and associated_id.
    "attachments": {"storage_path", "instruction_record_id", "assessment_id", "subject_note_id"},
    "grade_scale_bands": {"grade_scale_id"},  # nested in its scale
    "grade_category_weights": {"grade_scale_id"},
}
# Single objects rather than lists, and lists nested in another.
KEYS = {
    "families": "family",
    "subject_compliance_mappings": "subject_requirement_mappings",
}
NESTED = {"grade_scale_bands": "bands", "grade_category_weights": "category_weights"}

@pytest.fixture
def family_data(client, db):
    """One family with something in every table."""
    seed_all()
    family, student, subject, school_year = household(client)
    profile = client.get("/api/compliance/profiles").json()[0]
    requirement = client.get(f"/api/compliance/profiles/{profile['id']}").json()["requirements"][0]
    client.patch(
        f"/api/school-years/{school_year['id']}",
        json={"compliance_profile_id": profile["id"], "grade": "1st"},
    )
    client.post(
        f"/api/compliance/requirements/{requirement['id']}/subjects",
        json={"subject_id": subject["id"]},
    )

    scale = post(
        client,
        "/api/grade-scales",
        family_id=family["id"],
        name="Own",
        bands=[{"letter": "P", "min_percentage": 0}],
        category_weights=[{"category": "test", "weight_percent": 100}],
    )
    client.patch(
        f"/api/settings?family_id={family['id']}",
        json={"active_grade_scale_id": scale["id"], "report_footer_text": "Footer"},
    )

    entry = curriculum(
        client, family, subject, lessons=[{"name": "First"}, {"name": "Second"}]
    )
    enrollment = enroll(client, student, entry)
    set_lesson(client, enrollment, 1, status="completed", completed_date="2026-09-01")
    set_lesson(client, enrollment, 2, status="excused", reason="Known")
    client.post(f"/api/enrollments/{enrollment['id']}/review/complete", json={})
    client.post(f"/api/enrollments/{enrollment['id']}/review/dismiss")
    course = post(client, "/api/course-records", enrollment_id=enrollment["id"])
    post(client, f"/api/course-records/{course['id']}/finalise", credit=1, grade="P")
    post(
        client,
        "/api/archived-reports",
        student_id=student["id"],
        kind="report_card",
        school_year_id=school_year["id"],
    )
    post(
        client,
        "/api/reporting-periods",
        family_id=family["id"],
        student_id=student["id"],
        name="Fall",
        start_date="2026-08-01",
        end_date="2026-12-31",
    )
    post(
        client,
        "/api/graduation-plan/categories",
        student_id=student["id"],
        name="Math",
        credits=3,
        subject_ids=[subject["id"]],
    )
    post(client, "/api/subject-notes", enrollment_id=enrollment["id"], text="Note")
    post(
        client,
        "/api/reading-log",
        student_id=student["id"],
        title="Book",
        author="Author",
        started_date="2026-09-01",
        finished_date="2026-09-03",
        notes="Good",
    )

    record = post(
        client,
        "/api/quick-log",
        student_id=student["id"],
        subject_id=subject["id"],
        enrollment_id=enrollment["id"],
        date="2026-09-02",
        duration_minutes=30,
    )
    post(
        client,
        "/api/assessments",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        name="Work",
        status="done",
        date="2026-09-02",
        points_earned=1,
        points_possible=2,
    )
    attached = client.post(
        "/api/attachments",
        data={"associated_type": "instruction_record", "associated_id": record["id"]},
        files={"file": ("sheet.png", PNG + b"sheet", "image/png")},
    )
    routine = post(
        client,
        "/api/routine/items",
        student_id=student["id"],
        subject_id=subject["id"],
        enrollment_id=enrollment["id"],
        activity_description="Daily",
        duration_minutes=20,
        start_time="09:00",
        weekdays=[0, 2],
    )
    client.put(f"/api/routine/items/{routine['id']}/skips/2026-09-02")
    photo = client.post(
        f"/api/students/{student['id']}/photo",
        files={"file": ("me.png", PNG + b"photo", "image/png")},
    )
    logo = client.post(
        f"/api/settings/report-logo?family_id={family['id']}",
        files={"file": ("logo.png", PNG + b"logo", "image/png")},
    )
    assert (attached.status_code, photo.status_code, logo.status_code) == (201, 200, 200)
    return family


def _plain(value):
    if isinstance(value, enum.Enum):
        return value.value
    if isinstance(value, datetime):
        return value
    if isinstance(value, (date, time)):
        return value.isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, Decimal):
        return float(value)
    return value


def _exported(data: dict, table: str) -> list[dict]:
    if table in NESTED:
        return [row for scale in data["grade_scales"] for row in scale[NESTED[table]]]
    value = data[KEYS.get(table, table)]
    return [value] if isinstance(value, dict) else value


def _same(stored, exported) -> bool:
    if isinstance(stored, datetime):
        return datetime.fromisoformat(exported) == stored
    return _plain(stored) == exported


def _archive(client, family) -> zipfile.ZipFile:
    response = client.get(f"/api/export/backup?family_id={family['id']}")
    assert response.status_code == 200, response.text
    return zipfile.ZipFile(io.BytesIO(response.content))


def test_every_stored_value_is_exported(client, db, family_data):
    data = json.loads(_archive(client, family_data).read("data.json"))
    assert client.get(f"/api/export/json?family_id={family_data['id']}").json() == data

    missing = []
    for table in Base.metadata.sorted_tables:
        if table.name in REFERENCE_TABLES | INSTALLATION_TABLES:
            continue
        stored = db.execute(select(table)).mappings().all()
        assert stored, f"the test stores nothing in {table.name}"
        skipped = UNEXPORTED_COLUMNS | UNEXPORTED_BY_TABLE.get(table.name, set())
        columns = [c.name for c in table.columns if c.name not in skipped]
        rows = _exported(data, table.name)
        assert len(rows) == len(stored), table.name
        for row in stored:
            if not any(
                all(c in out and _same(row[c], out[c]) for c in columns) for out in rows
            ):
                best = max(rows, key=lambda out: out.get("id") == str(row.get("id")))
                missing.append(
                    (table.name, [c for c in columns if c not in best or not _same(row[c], best[c])])
                )

    assert missing == []
    (attachment,) = data["attachments"]
    assert attachment["associated_type"] == "instruction_record"
    assert attachment["associated_id"] == data["instruction_records"][0]["id"]


def test_the_archive_holds_every_stored_file(client, db, family_data):
    archive = _archive(client, family_data)
    held = sorted(archive.read(name) for name in archive.namelist() if name != "data.json")
    stored = sorted(p.read_bytes() for p in _stored_files(db))

    assert len(stored) == 4
    assert held == stored

    data = json.loads(archive.read("data.json"))
    assert archive.read(f"student_photos/{data['students'][0]['photo_path']}") == PNG + b"photo"
    logo = data["settings"]["report_branding_logo_path"]
    assert archive.read(f"report_logo/{logo}") == PNG + b"logo"


def _stored_files(db) -> list[Path]:
    """The files the rows point at."""
    tables = Base.metadata.tables
    names = [
        *db.scalars(select(tables["attachments"].c.storage_path)),
        *db.scalars(select(tables["students"].c.photo_path)),
        *db.scalars(select(tables["settings"].c.report_branding_logo_path)),
        *db.scalars(select(tables["archived_reports"].c.storage_path)),
    ]
    return [Path(app_config.attachments_dir) / name for name in names]


def test_mappings_name_their_requirement(client, family_data):
    data = json.loads(_archive(client, family_data).read("data.json"))
    (mapping,) = data["subject_requirement_mappings"]

    assert mapping["state_code"] == "IL"
    assert mapping["profile_version"] and mapping["requirement_label"]


def test_a_logo_path_leading_outside_the_attachments_is_not_read(client, db, family_data, tmp_path):
    outside = tmp_path / "outside.txt"
    outside.write_text("secret")
    # A value stored before the API refused it.
    db.execute(Base.metadata.tables["settings"].update().values(report_branding_logo_path=str(outside)))
    db.commit()

    archive = _archive(client, family_data)

    assert not [n for n in archive.namelist() if n.startswith("report_logo/")]
