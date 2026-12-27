import logging
import shutil
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.compliance.seed import seed_all
from app.core.backup import BackupError, write_backup
from app.core.config import settings as app_config
from app.core.db import get_db
from app.models import Base

router = APIRouter(prefix="/api/admin", tags=["admin"])
logger = logging.getLogger("uvicorn.error")

# Compliance profiles/requirements are reference data seeded from compliance/*.yaml,
# not user data — a factory reset wipes everything a family entered, then re-seeds
# these so the freshly-reset app still has state requirements available immediately.
_SEEDED_TABLES = {"compliance_profiles", "compliance_requirements"}
# The sign-in belongs to the installation, so erasing the records does not open it to
# everyone on the network.
_KEPT_TABLES = _SEEDED_TABLES | {"sign_in", "sign_in_sessions"}

# The request has to carry this value, so that a stray or mistaken call erases nothing.
RESET_CONFIRMATION = "RESET"


class FactoryResetRequest(BaseModel):
    confirm: str = ""


class FactoryResetStatus(BaseModel):
    enabled: bool


class FactoryResetResult(BaseModel):
    # The name of the archive written to the backup directory before erasing.
    backup: str


def _require_backup_dir() -> None:
    """The backup has to go to an existing directory that the reset does not empty."""
    backups = Path(app_config.backup_dir)
    if not backups.is_dir():
        raise HTTPException(
            409,
            f"Factory reset not run: the backup directory {backups} does not exist. "
            "Mount a volume there.",
        )
    if backups.resolve().is_relative_to(Path(app_config.attachments_dir).resolve()):
        raise HTTPException(
            409,
            "Factory reset not run: the backup directory must be outside the attachments "
            "directory.",
        )


@router.get("/factory-reset", response_model=FactoryResetStatus)
def factory_reset_status():
    return FactoryResetStatus(enabled=app_config.allow_factory_reset)


@router.post("/factory-reset", response_model=FactoryResetResult)
def factory_reset(payload: FactoryResetRequest | None = None, db: Session = Depends(get_db)):
    """Irreversibly deletes every family's data, resetting the app to a fresh-install
    state. It is refused unless ALLOW_FACTORY_RESET is set, and the request body must be
    {"confirm": "RESET"}. A backup of the database and the stored files is written first,
    and nothing is erased if it cannot be.
    """
    if not app_config.allow_factory_reset:
        raise HTTPException(
            403,
            "Factory reset is turned off. Set ALLOW_FACTORY_RESET=true and restart the app "
            "to allow it.",
        )
    if payload is None or payload.confirm != RESET_CONFIRMATION:
        raise HTTPException(
            400,
            f'Factory reset not run: send {{"confirm": "{RESET_CONFIRMATION}"}} '
            "in the request body to confirm it.",
        )

    _require_backup_dir()
    try:
        backup = write_backup("kayledex-before-reset")
    except BackupError as error:
        # The reason can name the database server and its paths, so it stays in the log.
        logger.error("Factory reset not run: the backup failed: %s", error)
        raise HTTPException(
            500,
            "Factory reset not run: the backup could not be written. The app log says why.",
        ) from error

    table_names = [
        t.name for t in reversed(Base.metadata.sorted_tables) if t.name not in _KEPT_TABLES
    ]
    tables = ", ".join(f'"{name}"' for name in table_names)
    db.execute(text(f"TRUNCATE TABLE {tables} RESTART IDENTITY CASCADE"))
    db.commit()
    seed_all()

    attachments_dir = Path(app_config.attachments_dir)
    if attachments_dir.is_dir():
        for entry in attachments_dir.iterdir():
            if entry.is_file():
                entry.unlink()
            elif entry.is_dir():
                shutil.rmtree(entry)

    return FactoryResetResult(backup=backup.name)
