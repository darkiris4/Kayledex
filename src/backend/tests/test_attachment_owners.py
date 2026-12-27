"""An attachment has one owner, goes when it does, and takes its file with it."""

from __future__ import annotations

import uuid
from pathlib import Path

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.core.orphans import find_orphans
from app.models import Attachment
from tests.helpers import PNG, curriculum, enroll, household, post


def _setup(client):
    family, student, subject, _ = household(client)
    enrollment = enroll(client, student, curriculum(client, family, subject, lesson_count=3))
    record = post(
        client,
        "/api/quick-log",
        student_id=student["id"],
        subject_id=subject["id"],
        date="2026-09-02",
    )
    assignment = post(
        client,
        "/api/assessments",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        name="Work",
        status="done",
        date="2026-09-02",
    )
    note = post(client, "/api/subject-notes", enrollment_id=enrollment["id"], text="Note")
    return student, {"instruction_record": record, "assessment": assignment, "subject_note": note}


def _attach(client, kind, owner) -> dict:
    response = client.post(
        "/api/attachments",
        data={"associated_type": kind, "associated_id": owner["id"]},
        files={"file": ("page.png", PNG, "image/png")},
    )
    assert response.status_code == 201, response.text
    assert response.json()["associated_type"] == kind
    assert response.json()["associated_id"] == owner["id"]
    return response.json()


def _files(db, *attachments) -> list[Path]:
    ids = [uuid.UUID(a["id"]) for a in attachments]
    names = db.scalars(select(Attachment.storage_path).where(Attachment.id.in_(ids))).all()
    db.rollback()
    return [Path(settings.attachments_dir) / name for name in names]


@pytest.mark.parametrize(
    "path",
    [
        "/api/instruction-records/{instruction_record}",
        "/api/assessments/{assessment}",
        "/api/subject-notes/{subject_note}",
        "/api/school-days/{school_day}",
        "/api/students/{student}",
    ],
)
def test_deleting_an_owner_removes_its_rows_and_files(client, db, path):
    student, owners = _setup(client)
    attached = {kind: _attach(client, kind, owner) for kind, owner in owners.items()}
    before = {kind: _files(db, a)[0] for kind, a in attached.items()}
    ids = {kind: owner["id"] for kind, owner in owners.items()}
    ids |= {"student": student["id"], "school_day": owners["instruction_record"]["school_day_id"]}
    gone = {
        "/api/school-days/{school_day}": ["instruction_record"],
        "/api/students/{student}": list(owners),
    }.get(path) or [kind for kind in owners if f"{{{kind}}}" in path]

    assert client.delete(path.format(**ids)).status_code == 204

    for kind, file in before.items():
        remaining = client.get(
            f"/api/attachments?associated_type={kind}&associated_id={owners[kind]['id']}"
        ).json()
        assert file.exists() == (kind not in gone)
        assert len(remaining) == (kind not in gone)


@pytest.mark.parametrize("owners", [0, 2])
def test_an_attachment_has_exactly_one_owner(client, db, owners):
    _, records = _setup(client)
    keys = dict(
        [
            ("instruction_record_id", records["instruction_record"]["id"]),
            ("assessment_id", records["assessment"]["id"]),
        ][:owners]
    )
    db.add(Attachment(filename="a", storage_path="a", content_type="image/png", **keys))

    with pytest.raises(IntegrityError, match="ck_attachments_one_owner"):
        db.commit()


def test_the_database_removes_rows_with_their_owner(client, db):
    _, owners = _setup(client)
    _attach(client, "assessment", owners["assessment"])

    db.execute(text("DELETE FROM assessments"))
    db.commit()

    assert db.scalars(select(Attachment)).all() == []


def test_the_report_lists_rows_without_files_and_files_without_rows(
    client, db, monkeypatch, tmp_path
):
    monkeypatch.setattr(settings, "attachments_dir", str(tmp_path))
    student, owners = _setup(client)
    lost = _attach(client, "assessment", owners["assessment"])
    _attach(client, "subject_note", owners["subject_note"])
    client.post(
        f"/api/students/{student['id']}/photo", files={"file": ("me.png", PNG, "image/png")}
    )
    (lost_file,) = _files(db, lost)
    lost_file.unlink()
    (tmp_path / "stray.pdf").write_bytes(b"%PDF")
    (tmp_path / ".gitkeep").touch()

    rows, files = find_orphans(db)

    assert rows == [(lost_file.name, f"attachment 'page.png' ({lost['id']})")]
    assert files == ["stray.pdf"]
