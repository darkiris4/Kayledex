"""An export read back in adds the same family under new ids."""

from __future__ import annotations

import io
import json
import uuid
import zipfile
from pathlib import Path

import pytest
from sqlalchemy import func, select

from app.core import importer
from app.core.config import settings as app_config
from app.models import Base, Family
from tests.helpers import household, post
from tests.test_backup import family_data  # noqa: F401  a family with something everywhere

ZIP = {"Content-Type": "application/zip"}


@pytest.fixture(autouse=True)
def _own_attachments(monkeypatch, tmp_path):
    monkeypatch.setattr(app_config, "attachments_dir", str(tmp_path / "attachments"))


def _export(client, family) -> bytes:
    response = client.get(f"/api/export/backup?family_id={family['id']}")
    assert response.status_code == 200
    return response.content


def _data(archive: bytes) -> dict:
    return json.loads(zipfile.ZipFile(io.BytesIO(archive)).read("data.json"))


def _counts(db) -> dict[str, int]:
    return {
        table.name: db.scalar(select(func.count()).select_from(table))
        for table in Base.metadata.sorted_tables
    }


def _stored() -> list[str]:
    root = Path(app_config.attachments_dir)
    return sorted(p.name for p in root.iterdir()) if root.is_dir() else []


def _repack(archive: bytes, change=None, extra: dict[str, bytes] | None = None, drop=()) -> bytes:
    """The archive with its data changed, files added or files left out."""
    source = zipfile.ZipFile(io.BytesIO(archive))
    data = json.loads(source.read("data.json"))
    if change:
        change(data)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as target:
        target.writestr("data.json", json.dumps(data))
        for name in source.namelist():
            if name != "data.json" and not name.startswith(tuple(drop) or ("\0",)):
                target.writestr(name, source.read(name))
        for name, contents in (extra or {}).items():
            target.writestr(name, contents)
    return out.getvalue()


def _send(client, body: bytes, url="/api/import", headers=ZIP):
    return client.post(url, content=body, headers=headers)


def _comparable(data: dict) -> str:
    """The data with every id and stored file name replaced by where it first appears,
    so that two exports of the same records compare equal."""
    seen: dict[str, str] = {}

    def plain(value, key=""):
        if key in ("created_at", "updated_at", "fingerprint", "storage_path", "photo_path",
                   "report_branding_logo_path", "compliance_requirement_id"):
            return None if value is None else key
        if isinstance(value, dict):
            return {k: plain(v, k) for k, v in value.items()}
        if isinstance(value, list):
            return sorted((plain(v) for v in value), key=lambda v: json.dumps(v, sort_keys=True))
        if key == "id" or key.endswith("_id"):
            return None if value is None else "id"
        return value

    return json.dumps(plain(data), sort_keys=True, indent=1)


def test_an_export_reads_back_as_the_same_records(client, db, family_data):
    original = _export(client, family_data)
    before = _counts(db)
    files = _stored()

    response = _send(client, original)

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["family_name"] == family_data["name"] and body["name_in_use"] is True
    assert body["warnings"] == []
    assert body["family_id"] != family_data["id"]
    after = _counts(db)
    for table, count in before.items():
        if table not in ("compliance_profiles", "compliance_requirements", "sign_in", "sign_in_sessions"):
            assert after[table] == 2 * count, table
    assert len(_stored()) == 2 * len(files)

    copy = _export(client, {"id": body["family_id"]})
    assert _comparable(_data(copy)) == _comparable(_data(original))
    old, new = zipfile.ZipFile(io.BytesIO(original)), zipfile.ZipFile(io.BytesIO(copy))
    contents = lambda z: sorted(z.read(n) for n in z.namelist() if n != "data.json")
    assert contents(old) == contents(new)
    # The first family is as it was.
    assert _data(_export(client, family_data)) == _data(original)


def test_a_finalised_record_is_not_shown_as_changed(client, family_data):
    def records(student_id):
        return client.get(f"/api/course-records?student_id={student_id}").json()

    old = _data(_export(client, family_data))["students"][0]["id"]
    # The fixture logs work after finalising, so it is finalised again over that work.
    post(client, f"/api/course-records/{records(old)[0]['id']}/finalise", credit=1, grade=None)
    assert records(old)[0]["changed_since_finalised"] is False

    body = _send(client, _export(client, family_data)).json()

    assert records(body["student_ids"][0])[0]["changed_since_finalised"] is False


def test_a_preview_stores_nothing(client, db, family_data):
    archive = _export(client, family_data)
    before, files = _counts(db), _stored()

    response = _send(client, archive, "/api/import/preview")

    assert response.status_code == 200, response.text
    assert response.json()["students"] == ["Kaylee"]
    assert response.json()["family_id"] is None
    assert (_counts(db), _stored()) == (before, files)


def test_a_json_export_is_imported_without_its_files(client, family_data):
    data = client.get(f"/api/export/json?family_id={family_data['id']}").content

    response = _send(client, data, headers={"Content-Type": "application/json"})

    assert response.status_code == 201, response.text
    assert "left out" in response.json()["warnings"][0]


def test_a_state_requirement_that_is_not_here_is_said(client, family_data):
    def change(data):
        data["compliance_profiles"][0]["version"] = "1900"
        data["subject_requirement_mappings"][0]["profile_version"] = "1900"

    response = _send(client, _repack(_export(client, family_data), change))

    assert response.status_code == 201, response.text
    assert len(response.json()["warnings"]) == 2


def test_an_export_without_a_version_or_later_columns_is_read(client, family_data):
    def change(data):
        del data["format_version"], data["compliance_profiles"], data["graduation_categories"]
        del data["graduation_category_subjects"], data["settings"]["pace_shown"]

    response = _send(client, _repack(_export(client, family_data), change))

    assert response.status_code == 201, response.text


def _set(path, value):
    def change(data):
        target = data
        for step in path[:-1]:
            target = target[step]
        target[path[-1]] = value

    return change


@pytest.mark.parametrize(
    "change",
    [
        _set(["format_version"], 99),
        _set(["courses"], []),
        _set(["students"], "all"),
        _set(["subjects", 0, "name"], "x" * 500),
        _set(["subjects", 0, "name"], "a\u0000b"),
        _set(["subjects", 0, "name"], None),
        _set(["curricula", 0, "lesson_count"], 10**12),
        _set(["school_years", 0, "end_date"], "9999-01-01"),
        _set(["school_days", 0, "status"], "nap"),
        _set(["assessments", 0, "points_earned"], float("inf")),
        _set(["routine_items", 0, "weekdays"], [9]),
        _set(["course_record_versions", 0, "bands"], "A"),
        _set(["attachments", 0, "content_type"], "text/html"),
        _set(["instruction_records", 0, "subject_id"], str(uuid.uuid4())),
    ],
)
def test_a_malformed_export_adds_nothing(client, db, family_data, change):
    archive = _repack(_export(client, family_data), change)
    before, files = _counts(db), _stored()

    response = _send(client, archive)

    assert response.status_code == 422, response.text
    assert (_counts(db), _stored()) == (before, files)


def test_records_cannot_be_attached_to_a_family_already_here(client, db, family_data):
    other, _, subject, _ = household(client)
    archive = _repack(
        _export(client, family_data), _set(["instruction_records", 0, "subject_id"], subject["id"])
    )

    assert _send(client, archive).status_code == 422


@pytest.mark.parametrize("name", ["../escape", "/etc/passwd", "attachments/../../x", "a\\..\\b"])
def test_a_path_in_the_archive_is_refused(client, family_data, name):
    archive = _repack(_export(client, family_data), extra={name: b"x"})
    files = _stored()

    response = _send(client, archive)

    assert response.status_code == 422
    assert _stored() == files


def test_a_stored_name_in_the_data_is_never_used_as_a_path(client, family_data):
    archive = _repack(
        _export(client, family_data), _set(["students", 0, "photo_path"], "../../etc/hostname")
    )

    response = _send(client, archive)

    assert response.status_code == 201
    assert "left out" in response.json()["warnings"][0]


def test_a_changed_archived_report_is_refused(client, family_data):
    archive = _export(client, family_data)
    name = _data(archive)["archived_reports"][0]["storage_path"]
    changed = _repack(archive, drop=["archived_reports/"], extra={f"archived_reports/{name}": b"%PDF no"})

    assert _send(client, changed).status_code == 422


def test_a_file_that_unpacks_too_large_is_refused(client, family_data, monkeypatch):
    monkeypatch.setattr(app_config, "import_max_mb", 1)
    bomb = _repack(_export(client, family_data), extra={"attachments/zeros": b"0" * (3 * 1024 * 1024)})
    assert len(bomb) < 1024 * 1024

    response = _send(client, bomb)

    assert response.status_code == 422 and "unpacks" in response.json()["detail"]


def test_an_oversized_upload_is_refused(client, monkeypatch):
    monkeypatch.setattr(app_config, "import_max_mb", 1)

    assert _send(client, b"0" * (1024 * 1024 + 1)).status_code == 413


def test_a_large_entry_is_not_unpacked_past_its_limit(client, family_data, monkeypatch):
    monkeypatch.setattr(importer, "MAX_ATTACHMENT_BYTES", 8)

    assert _send(client, _export(client, family_data)).status_code == 422


def test_one_packed_file_cannot_be_copied_without_limit(client, db, family_data, monkeypatch):
    archive = _export(client, family_data)

    def change(data):
        row = data["attachments"][0]
        data["attachments"] = [{**row, "id": row["id"]} for _ in range(400)]

    with zipfile.ZipFile(io.BytesIO(archive)) as packed:
        name = next(n for n in packed.namelist() if n.startswith("attachments/"))
    big = _repack(archive, change, drop=[name], extra={name: b"0" * (16 * 1024)})
    monkeypatch.setattr(app_config, "import_max_mb", 1)
    before, files = _counts(db), _stored()

    for url in ("/api/import/preview", "/api/import"):
        response = _send(client, big, url)

        assert response.status_code == 422 and "unpacks" in response.json()["detail"]
        assert (_counts(db), _stored()) == (before, files)


def test_one_packed_file_cannot_become_files_without_number(client, family_data, monkeypatch):
    def change(data):
        data["attachments"] = data["attachments"][:1] * 50

    archive = _repack(_export(client, family_data), change)
    monkeypatch.setattr(importer, "MAX_ENTRIES", 20)

    assert _send(client, archive).status_code == 422


def test_an_unbounded_compression_method_is_refused(client, family_data):
    out = io.BytesIO(_export(client, family_data))
    with zipfile.ZipFile(out, "a") as archive:
        archive.writestr("attachments/x", b"x", compress_type=zipfile.ZIP_BZIP2)

    assert _send(client, out.getvalue()).status_code == 422


def test_an_oversized_list_of_entries_is_refused(client, family_data, monkeypatch):
    monkeypatch.setattr(importer, "MAX_DIRECTORY_BYTES", 16)

    assert _send(client, _export(client, family_data)).status_code == 422


@pytest.mark.parametrize(
    "change",
    [
        _set(["school_years", 0, "id"], []),
        _set(["grade_scales", 0, "bands"], 3),
        _set(["grade_scales", 0, "id"], {}),
    ],
)
def test_a_value_of_the_wrong_shape_adds_nothing(client, db, family_data, change):
    archive = _repack(_export(client, family_data), change)
    before, files = _counts(db), _stored()

    assert _send(client, archive).status_code == 422
    assert (_counts(db), _stored()) == (before, files)


@pytest.mark.parametrize("body", [b"", b"nonsense", b"[]", b'{"family": 1}', b"[" * 100_000])
def test_something_else_is_refused(client, db, body):
    assert _send(client, body).status_code == 422
    assert db.scalar(select(func.count()).select_from(Family)) == 0


def test_a_form_post_is_refused(client):
    response = client.post("/api/import", files={"file": ("x.zip", b"x", "application/zip")})

    assert response.status_code == 415
