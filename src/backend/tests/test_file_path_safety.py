"""Stored and submitted file names cannot reach outside the attachments directory."""

from __future__ import annotations

import io
import uuid
import zipfile
from pathlib import Path, PurePosixPath

import pytest
from sqlalchemy import select

from app.core.config import settings as app_config
from app.core.files import entry_filename, static_file, stored_file
from app.models import Base
from app.reports.service import _resolve_logo_data_uri
from tests.helpers import household, post

PNG = b"\x89PNG\r\n\x1a\n"


def _set_logo(client, family, value):
    return client.patch(
        f"/api/settings?family_id={family['id']}", json={"report_branding_logo_path": value}
    )


def _upload_logo(client, family, content=b"logo") -> str:
    response = client.post(
        f"/api/settings/report-logo?family_id={family['id']}",
        files={"file": ("logo.png", PNG + content, "image/png")},
    )
    assert response.status_code == 200, response.text
    return response.json()["report_branding_logo_path"]


def _store_logo_value(db, value: str) -> None:
    table = Base.metadata.tables["settings"]
    db.execute(table.update().values(report_branding_logo_path=value))
    db.commit()


@pytest.fixture
def outside(tmp_path) -> Path:
    path = tmp_path / "outside.png"
    path.write_bytes(PNG + b"secret")
    return path


def test_the_settings_refuse_any_logo_that_was_not_uploaded(client, outside):
    family, *_ = household(client)
    own = _upload_logo(client, family)
    directory = Path(app_config.attachments_dir)
    (directory / "other.png").write_bytes(PNG)
    (directory / f"report-logo-{uuid.uuid4()}.png").symlink_to(outside)
    link = next(p.name for p in directory.iterdir() if p.is_symlink())
    try:
        for value in (
            str(outside),
            "/etc/passwd",
            "../outside.png",
            f"sub/../{own}",
            "other.png",
            f"report-logo-{uuid.uuid4()}.png",
            "a" * 400,
            "",
            link,
        ):
            assert _set_logo(client, family, value).status_code == 422, value
    finally:
        (directory / link).unlink()
        (directory / "other.png").unlink()

    assert _set_logo(client, family, own).json()["report_branding_logo_path"] == own
    assert _set_logo(client, family, None).json()["report_branding_logo_path"] is None
    assert _set_logo(client, family, own).status_code == 200


def test_one_family_cannot_take_the_logo_of_another(client):
    first, *_ = household(client)
    second = post(client, "/api/families", name="Another Family")
    theirs = _upload_logo(client, first)

    assert _set_logo(client, second, theirs).status_code == 422


def test_a_stored_outside_path_is_neither_read_nor_removed(client, db, outside):
    family, *_ = household(client)
    _upload_logo(client, family)
    _store_logo_value(db, str(outside))

    embedded = _resolve_logo_data_uri(uuid.UUID(family["id"]), db)
    assert client.delete(f"/api/settings/report-logo?family_id={family['id']}").status_code == 200

    assert stored_file(str(outside)) is None
    assert embedded == _resolve_logo_data_uri(uuid.uuid4(), db)  # the bundled mark
    assert outside.read_bytes() == PNG + b"secret"


@pytest.mark.parametrize(
    "filename, expected",
    [
        ("sheet.png", "sheet.png"),
        ("../../etc/passwd", "passwd"),
        ("..\\..\\windows\\evil.png", "evil.png"),
        ("/absolute/sheet.png", "sheet.png"),
        ("bad\r\n\tname.png", "badname.png"),
        ("folder/", "file"),
    ],
)
def test_entry_filenames_carry_no_path(filename, expected):
    assert entry_filename(filename) == expected


def test_long_entry_filenames_keep_their_extension():
    name = entry_filename("é" * 300 + ".png")

    assert name.endswith(".png") and len(name.encode()) <= 200


def test_backup_entries_stay_inside_their_folder(client, db):
    family, student, subject, _ = household(client)
    record = post(
        client,
        "/api/quick-log",
        student_id=student["id"],
        subject_id=subject["id"],
        date="2026-09-02",
    )
    uploaded = client.post(
        "/api/attachments",
        data={"associated_type": "instruction_record", "associated_id": record["id"]},
        files={"file": ("../../../escape.png", PNG, "image/png")},
    )
    assert uploaded.status_code == 201, uploaded.text

    response = client.get(f"/api/export/backup?family_id={family['id']}")
    archive = zipfile.ZipFile(io.BytesIO(response.content))

    (entry,) = [n for n in archive.namelist() if n != "data.json"]
    attachment_id = db.scalar(select(Base.metadata.tables["attachments"].c.id))
    assert entry == f"attachments/{attachment_id}_escape.png"
    assert ".." not in PurePosixPath(entry).parts


def test_only_files_of_the_frontend_are_served_from_a_requested_path(tmp_path):
    root = tmp_path / "static"
    (root / "vendor").mkdir(parents=True)
    (root / "vendor" / "lib.js").write_text("x")
    (tmp_path / "secret").write_text("x")
    (root / "link").symlink_to(tmp_path / "secret")

    assert static_file(root, "vendor/lib.js") == root / "vendor" / "lib.js"
    for path in ["../secret", "vendor/../../secret", str(tmp_path / "secret"), "link", "a\0b", "x" * 5000, ""]:
        assert static_file(root, path) is None
