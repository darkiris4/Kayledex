from __future__ import annotations

import logging
import os
import stat
import subprocess
import tarfile
import uuid

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.core.backup import _connection_env
from app.core.config import settings


def _family_names(client) -> list[str]:
    return [f["name"] for f in client.get("/api/families").json()]


def _reset(client, **request_args):
    request_args.setdefault("json", {"confirm": "RESET"})
    return client.post("/api/admin/factory-reset", **request_args)


def test_factory_reset_is_off_by_default(client, monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "backup_dir", str(tmp_path))
    client.post("/api/families", json={"name": "The Test Family"})

    assert client.get("/api/admin/factory-reset").json() == {"enabled": False}
    resp = _reset(client)

    assert resp.status_code == 403
    assert "ALLOW_FACTORY_RESET" in resp.json()["detail"]
    assert _family_names(client) == ["The Test Family"]
    assert list(tmp_path.iterdir()) == []


@pytest.mark.parametrize(
    "request_args",
    [
        {"json": None},
        {"json": {}},
        {"json": {"confirm": "yes"}},
        {"json": None, "content": '{"confirm": "RESET"}'},
        {
            "json": None,
            "content": '{"confirm": "RESET"}',
            "headers": {"Content-Type": "text/plain"},
        },
    ],
    ids=["no body", "no value", "wrong value", "no content type", "not sent as JSON"],
)
def test_factory_reset_without_confirmation_erases_nothing(client, backups, request_args):
    client.post("/api/families", json={"name": "The Test Family"})

    assert client.get("/api/admin/factory-reset").json() == {"enabled": True}
    resp = _reset(client, **request_args)

    assert resp.status_code in (400, 422)
    assert _family_names(client) == ["The Test Family"]
    assert list(backups.iterdir()) == []


def test_factory_reset_wipes_data_but_keeps_compliance_profiles(client, backups):
    family = client.post("/api/families", json={"name": "The Test Family"}).json()
    client.post("/api/students", json={"family_id": family["id"], "name": "Kaylee"})

    profiles_before = client.get("/api/compliance/profiles").json()

    resp = _reset(client)
    assert resp.status_code == 200

    assert client.get("/api/families").json() == []
    assert client.get(f"/api/students?family_id={family['id']}").json() == []

    profiles_after = client.get("/api/compliance/profiles").json()
    assert [p["state_code"] for p in profiles_after] == [p["state_code"] for p in profiles_before]


def test_factory_reset_backs_up_the_database_and_files_first(client, backups, tmp_path):
    client.post("/api/families", json={"name": "The Test Family"})
    (tmp_path / "attachments" / "worksheet.pdf").write_bytes(b"%PDF-1.4")

    name = _reset(client).json()["backup"]

    assert [p.name for p in backups.iterdir()] == [name]
    assert list((tmp_path / "attachments").iterdir()) == []
    assert stat.S_IMODE((backups / name).stat().st_mode) == 0o600
    with tarfile.open(backups / name) as tar:
        tar.extractall(tmp_path / "restored", filter="data")
    assert (tmp_path / "restored" / "attachments" / "worksheet.pdf").read_bytes() == b"%PDF-1.4"

    # The dump loads into an empty database, as scripts/restore.sh loads it.
    database = f"kayledex_restore_{uuid.uuid4().hex[:8]}"
    admin = create_engine(settings.database_url, isolation_level="AUTOCOMMIT")
    url = make_url(settings.database_url).set(database=database)
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{database}"'))
    restored = create_engine(url)
    try:
        subprocess.run(
            ["psql", "-v", "ON_ERROR_STOP=1", "-q", "-f", tmp_path / "restored" / "database.sql"],
            env={**os.environ, **_connection_env(), "PGDATABASE": database},
            check=True,
            capture_output=True,
        )
        with restored.connect() as conn:
            assert conn.execute(text("SELECT name FROM families")).scalar() == "The Test Family"
    finally:
        restored.dispose()
        with admin.connect() as conn:
            conn.execute(text(f'DROP DATABASE "{database}" WITH (FORCE)'))
        admin.dispose()


def test_factory_reset_backs_up_the_files_of_a_linked_directory(
    client, backups, monkeypatch, tmp_path
):
    (tmp_path / "attachments" / "worksheet.pdf").write_bytes(b"%PDF-1.4")
    (tmp_path / "linked").symlink_to(tmp_path / "attachments")
    monkeypatch.setattr(settings, "attachments_dir", str(tmp_path / "linked"))

    name = _reset(client).json()["backup"]

    with tarfile.open(backups / name) as tar:
        assert tar.getmember("attachments/worksheet.pdf").isfile()


def test_factory_reset_erases_nothing_when_the_backup_fails(client, backups, monkeypatch):
    client.post("/api/families", json={"name": "The Test Family"})
    monkeypatch.setenv("PATH", "")

    resp = _reset(client)

    assert resp.status_code == 500
    assert "backup could not be written" in resp.json()["detail"]
    assert _family_names(client) == ["The Test Family"]
    assert list(backups.iterdir()) == []


@pytest.mark.parametrize("inside", [False, True], ids=["missing", "inside attachments"])
def test_factory_reset_needs_a_backup_directory_that_is_kept(
    client, backups, monkeypatch, tmp_path, inside
):
    client.post("/api/families", json={"name": "The Test Family"})
    target = tmp_path / "attachments" / "backups" if inside else tmp_path / "nowhere"
    if inside:
        target.mkdir()
    monkeypatch.setattr(settings, "backup_dir", str(target))

    resp = _reset(client)

    assert resp.status_code == 409
    assert _family_names(client) == ["The Test Family"]


def test_a_failed_backup_logs_the_reason_without_returning_it(
    client, backups, monkeypatch, caplog
):
    monkeypatch.setattr(settings, "database_url", "postgresql+psycopg://u:p@db.invalid/x")

    with caplog.at_level(logging.ERROR, logger="uvicorn.error"):
        resp = _reset(client)

    assert resp.status_code == 500
    assert "db.invalid" not in resp.text and "pg_dump" not in resp.text
    assert "db.invalid" in caplog.text
