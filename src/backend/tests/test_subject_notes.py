"""Subject notes, with or without a curriculum, and their attachments."""

from __future__ import annotations

import io
import json
import uuid
import zipfile
from datetime import date
from pathlib import Path

from app.core.config import settings
from tests.helpers import curriculum, enroll, household, post

PDF = b"%PDF-1.4 placement"


def note_under_subject(client, student, subject, **fields):
    fields.setdefault("text", "Placement test: ready for level 3")
    return post(
        client, "/api/subject-notes", student_id=student["id"], subject_id=subject["id"], **fields
    )


def attach(client, note):
    response = client.post(
        "/api/attachments",
        data={"associated_type": "subject_note", "associated_id": note["id"]},
        files={"file": ("result.pdf", PDF, "application/pdf")},
    )
    assert response.status_code == 201, response.text
    return response.json()


def stored_files() -> set[str]:
    directory = Path(settings.attachments_dir)
    return {p.name for p in directory.iterdir()} if directory.is_dir() else set()


def test_a_note_needs_no_curriculum(client):
    _, student, subject, _ = household(client)

    note = note_under_subject(client, student, subject, date="2026-09-01")

    assert note["enrollment_id"] is None
    assert note["date"] == "2026-09-01"
    assert note_under_subject(client, student, subject)["date"] == date.today().isoformat()
    missing = client.post("/api/subject-notes", json={"text": "x", "student_id": student["id"]})
    assert missing.status_code == 422


def test_the_subject_and_curriculum_of_a_note_must_agree(client):
    family, student, subject, _ = household(client)
    art = post(client, "/api/subjects", family_id=family["id"], name="Art")
    sibling = post(client, "/api/students", family_id=family["id"], name="River")
    stranger = post(client, "/api/families", name="Another Family")
    elsewhere = post(client, "/api/subjects", family_id=stranger["id"], name="Math")
    mine = enroll(client, student, curriculum(client, family, subject))
    theirs = enroll(client, sibling, curriculum(client, family, subject, name="Two"))

    def create(**body):
        return client.post("/api/subject-notes", json={"text": "x", **body}).status_code

    assert create(enrollment_id=mine["id"], subject_id=art["id"]) == 422
    assert create(enrollment_id=theirs["id"], student_id=student["id"]) == 422
    assert create(student_id=student["id"], subject_id=elsewhere["id"]) == 404

    note = note_under_subject(client, student, subject)
    url = f"/api/subject-notes/{note['id']}"
    assert client.patch(url, json={"enrollment_id": theirs["id"]}).status_code == 422
    assert client.patch(url, json={"subject_id": elsewhere["id"]}).status_code == 404
    linked = client.patch(url, json={"enrollment_id": mine["id"], "date": "2026-09-02"}).json()
    assert (linked["enrollment_id"], linked["date"], linked["text"]) == (
        mine["id"],
        "2026-09-02",
        note["text"],
    )

    kept = client.patch(url, json={"subject_id": art["id"], "enrollment_id": mine["id"]})
    assert kept.status_code == 422

    moved = client.patch(url, json={"subject_id": art["id"]}).json()
    assert (moved["subject_id"], moved["enrollment_id"]) == (art["id"], None)
    assert client.patch(url, json={"text": " "}).status_code == 422


def test_removing_a_curriculum_keeps_its_note(client):
    family, student, subject, _ = household(client)
    enrollment = enroll(client, student, curriculum(client, family, subject))
    post(client, "/api/subject-notes", enrollment_id=enrollment["id"], text="Kept")

    assert client.delete(f"/api/enrollments/{enrollment['id']}").status_code == 204
    notes = client.get(f"/api/subject-notes?student_id={student['id']}").json()
    assert [(n["text"], n["enrollment_id"]) for n in notes] == [("Kept", None)]


def test_attachments_of_a_note_are_exported_and_removed_with_it(client):
    family, student, subject, _ = household(client)
    before = stored_files()
    note = note_under_subject(client, student, subject)
    attachment = attach(client, note)

    backup = client.get(f"/api/export/backup?family_id={family['id']}")
    with zipfile.ZipFile(io.BytesIO(backup.content)) as archive:
        assert archive.read(f"attachments/{attachment['id']}_result.pdf") == PDF
        assert json.loads(archive.read("data.json"))["attachments"] == [attachment]

    assert client.delete(f"/api/subject-notes/{note['id']}").status_code == 204
    assert client.get(f"/api/attachments/{attachment['id']}/download").status_code == 404
    assert stored_files() == before


def test_deleting_a_student_removes_note_attachments(client):
    _, student, subject, _ = household(client)
    before = stored_files()
    attach(client, note_under_subject(client, student, subject))

    assert client.delete(f"/api/students/{student['id']}").status_code == 204
    assert stored_files() == before


def test_an_attachment_needs_an_existing_note(client):
    response = client.post(
        "/api/attachments",
        data={"associated_type": "subject_note", "associated_id": str(uuid.uuid4())},
        files={"file": ("result.pdf", PDF, "application/pdf")},
    )

    assert response.status_code == 404
