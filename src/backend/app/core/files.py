"""Where stored files live and which names may reach them. Uploads sit directly in the
attachments directory under names the app makes, and nothing outside it is read,
removed or packed into an archive on the strength of a stored or submitted name."""

from __future__ import annotations

import re
from io import BytesIO
from pathlib import Path
from urllib.parse import quote

from PIL import Image

from app.core.config import settings as app_config

_REPORT_LOGO_NAME = re.compile(r"report-logo-[0-9a-f-]{36}\.(jpg|png|gif|webp)")
# Room for the prefix an archive entry adds within the 255 bytes most filesystems allow.
_MAX_ENTRY_NAME_BYTES = 200


def stored_file(name: str | None) -> Path | None:
    """The file of that name in the attachments directory, if there is one. A name that
    carries a path, or a link leading out of the directory, is refused."""
    if not name or "\0" in name or len(name) > 255 or Path(name).name != name:
        return None
    root = Path(app_config.attachments_dir).resolve()
    path = (root / name).resolve()
    return path if path.is_relative_to(root) and path.is_file() else None


def static_file(root: Path, path: str) -> Path | None:
    """The built frontend's file at a requested path, if it is one. A path that leads
    out of the frontend's directory is refused."""
    if not path or "\0" in path:
        return None
    root = root.resolve()
    try:
        candidate = (root / path).resolve()
        return candidate if candidate.is_relative_to(root) and candidate.is_file() else None
    except OSError:
        return None


def is_report_logo_name(name: str) -> bool:
    """Whether the name has the form given to an uploaded report logo."""
    return _REPORT_LOGO_NAME.fullmatch(name) is not None


def is_readable_image(contents: bytes) -> bool:
    """Whether the bytes decode as a whole image. A declared content type proves
    nothing, and a damaged logo stops the reports that embed it from rendering."""
    try:
        with Image.open(BytesIO(contents)) as image:
            image.load()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        return False
    return True


def entry_filename(filename: str) -> str:
    """An uploaded file's name made safe to use in an archive entry: no directories or
    control characters, and short enough to extract."""
    name = filename.replace("\\", "/").rsplit("/", 1)[-1]
    name = "".join(c for c in name if c.isprintable()) or "file"
    if len(name.encode()) <= _MAX_ENTRY_NAME_BYTES:
        return name
    suffix = Path(name).suffix[:16]
    room = _MAX_ENTRY_NAME_BYTES - len(suffix.encode())
    return name.encode()[:room].decode(errors="ignore") + suffix


def attachment_disposition(filename: str) -> str:
    """The Content-Disposition of a download whose name holds text a user typed (RFC
    6266). The name is sent encoded as UTF-8, with a plain ASCII form beside it for
    clients that read only that."""
    name = "".join("-" if c in "/\\" or not c.isprintable() else c for c in filename)
    plain = "".join(c if c.isascii() and c != '"' else "_" for c in name)
    return f"attachment; filename=\"{plain}\"; filename*=UTF-8''{quote(name, safe='')}"
