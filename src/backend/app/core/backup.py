"""A whole-server backup written by the app, in the layout `scripts/backup.sh` makes and
`scripts/restore.sh` reads: a plain SQL dump as `database.sql` and the stored files as
`attachments/`."""

from __future__ import annotations

import contextlib
import os
import subprocess
import tarfile
import tempfile
from datetime import datetime
from pathlib import Path

from sqlalchemy.engine import make_url

from app.core.config import settings as app_config


class BackupError(Exception):
    """The backup was not written."""


def _connection_env() -> dict[str, str]:
    """The database connection as libpq variables, which keeps the password out of the
    process list."""
    url = make_url(app_config.database_url)
    values = {
        "PGHOST": url.host,
        "PGPORT": str(url.port) if url.port else None,
        "PGUSER": url.username,
        "PGPASSWORD": url.password,
        "PGDATABASE": url.database,
    }
    for key, variable in (("host", "PGHOST"), ("sslmode", "PGSSLMODE")):
        if key in url.query:
            values[variable] = str(url.query[key])
    return {**os.environ, **{k: v for k, v in values.items() if v}}


def _dump_database(target: Path) -> None:
    try:
        subprocess.run(
            ["pg_dump", "--file", str(target)],
            env=_connection_env(),
            check=True,
            capture_output=True,
        )
    except FileNotFoundError as error:
        raise BackupError("pg_dump is not installed") from error
    except subprocess.CalledProcessError as error:
        raise BackupError(error.stderr.decode(errors="replace").strip()) from error


def _restrict(path: Path, directory: Path) -> None:
    """Creates the empty file readable by its owner alone, and gives it to the owner of
    the directory, who is the one to restore from it."""
    os.close(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600))
    owner = directory.stat()
    # Some mounts refuse a change of owner; the file then stays with the app's user.
    with contextlib.suppress(PermissionError):
        os.chown(path, owner.st_uid, owner.st_gid)


def write_backup(prefix: str) -> Path:
    """Writes the database and the stored files to one archive in the backup directory
    and returns its path. The archive holds every record, so only the owner of the
    directory can read it. Nothing is left behind when it fails."""
    name = f"{prefix}-{datetime.now():%Y%m%d-%H%M%S-%f}.tar.gz"
    archive = Path(app_config.backup_dir) / name
    partial = archive.with_name(f"{name}.partial")
    # Resolved, so that a linked directory is archived by its contents.
    attachments = Path(app_config.attachments_dir).resolve()
    try:
        with tempfile.TemporaryDirectory() as staging:
            dump = Path(staging) / "database.sql"
            _dump_database(dump)
            _restrict(partial, archive.parent)
            with tarfile.open(partial, "w:gz") as tar:
                tar.add(dump, "database.sql")
                if attachments.is_dir():
                    tar.add(attachments, "attachments")
                else:
                    empty = Path(staging) / "attachments"
                    empty.mkdir()
                    tar.add(empty, "attachments")
        partial.replace(archive)
    except OSError as error:
        raise BackupError(str(error)) from error
    finally:
        partial.unlink(missing_ok=True)
    return archive
