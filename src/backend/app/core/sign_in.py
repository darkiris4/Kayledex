"""The optional shared sign-in: password hashes, sessions, and a limit on wrong
passwords. Only the standard library is used."""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.models import SignIn, SignInSession

SESSION_LIFETIME = timedelta(days=30)
MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 1024

# scrypt with 16 MiB of memory and five passes, one of the settings OWASP recommends,
# which a small home server can afford.
_N, _R, _P = 2**14, 8, 5


def _scrypt(password: str, salt: bytes, n: int, r: int, p: int) -> bytes:
    # JSON can carry half of a surrogate pair, which strict encoding rejects.
    encoded = password.encode(errors="surrogatepass")
    return hashlib.scrypt(encoded, salt=salt, n=n, r=r, p=p, dklen=32)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = _scrypt(password, salt, _N, _R, _P)
    encoded = [base64.b64encode(part).decode() for part in (salt, digest)]
    return "$".join(["scrypt", str(_N), str(_R), str(_P), *encoded])


def password_matches(password: str, stored: str) -> bool:
    _, n, r, p, salt, digest = stored.split("$")
    found = _scrypt(password, base64.b64decode(salt), int(n), int(r), int(p))
    return hmac.compare_digest(found, base64.b64decode(digest))


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def current(db: Session) -> SignIn | None:
    """The sign-in, or nothing while it is off."""
    return db.get(SignIn, 1)


def start_session(db: Session) -> tuple[str, str]:
    """A new session's cookie token and CSRF token. The caller commits."""
    db.execute(delete(SignInSession).where(SignInSession.expires_at <= datetime.now(timezone.utc)))
    token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    db.add(
        SignInSession(
            token_hash=token_hash(token),
            csrf_token=csrf,
            expires_at=datetime.now(timezone.utc) + SESSION_LIFETIME,
        )
    )
    return token, csrf


def session_of(db: Session, token: str | None) -> SignInSession | None:
    if not token:
        return None
    session = db.get(SignInSession, token_hash(token))
    if session is None or session.expires_at <= datetime.now(timezone.utc):
        return None
    return session


def set_password(db: Session, password: str) -> None:
    """Turns sign-in on or changes its password, and signs every browser out. The
    caller commits."""
    sign_in = current(db)
    if sign_in is None:
        db.add(SignIn(id=1, password_hash=hash_password(password)))
    else:
        sign_in.password_hash = hash_password(password)
    db.execute(delete(SignInSession))


def turn_off(db: Session) -> None:
    """The caller commits."""
    db.execute(delete(SignInSession))
    db.execute(delete(SignIn))


class AttemptLimit:
    """Wrong passwords from one address within a while. Held in memory, so a restart of
    the app clears it."""

    attempts = 5
    window_seconds = 15 * 60

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._tries: dict[str, list[float]] = {}

    def take(self, address: str) -> int | None:
        """Counts an attempt before the password is looked at, so that attempts made at
        the same time are counted too. Returns the seconds to wait when there have been
        too many."""
        now = time.monotonic()
        with self._lock:
            self._tries = {
                key: recent
                for key, times in self._tries.items()
                if (recent := [t for t in times if now - t < self.window_seconds])
            }
            tries = self._tries.setdefault(address, [])
            if len(tries) >= self.attempts:
                return int(self.window_seconds - (now - tries[0])) + 1
            tries.append(now)
        return None

    def clear(self, address: str | None = None) -> None:
        with self._lock:
            if address is None:
                self._tries.clear()
            else:
                self._tries.pop(address, None)


attempt_limit = AttemptLimit()
