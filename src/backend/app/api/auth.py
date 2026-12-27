"""Turning the shared sign-in on and off, and signing in and out. Which requests need a
session is decided in app.core.gate."""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app.core import sign_in
from app.core.db import get_db
from app.core.gate import CSRF_COOKIE, SESSION_COOKIE
from app.schemas.auth import (
    AuthStatus,
    DisableRequest,
    LoginRequest,
    PasswordRequest,
    ReadToken,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _over_https(request: Request) -> bool:
    # The header comes from a reverse proxy. Believing it can only add the Secure flag
    # to the sender's own cookies.
    forwarded = request.headers.get("x-forwarded-proto", "").split(",")[0].strip()
    return request.url.scheme == "https" or forwarded.lower() == "https"


def _set_cookies(response: Response, request: Request, token: str, csrf: str) -> None:
    lifetime = int(sign_in.SESSION_LIFETIME.total_seconds())
    secure = _over_https(request)
    response.set_cookie(
        SESSION_COOKIE, token, max_age=lifetime, httponly=True, secure=secure, samesite="lax"
    )
    # Read by the page, which sends it back in a header with each change.
    response.set_cookie(CSRF_COOKIE, csrf, max_age=lifetime, secure=secure, samesite="lax")


def _clear_cookies(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE)
    response.delete_cookie(CSRF_COOKIE)


def _check_password(request: Request, password: str, stored: str) -> None:
    """Refuses a wrong password, and any password after too many wrong ones."""
    address = request.client.host if request.client else ""
    wait = sign_in.attempt_limit.take(address)
    if wait is not None:
        raise HTTPException(
            429,
            f"Too many wrong passwords. Try again in {(wait + 59) // 60} minutes.",
            headers={"Retry-After": str(wait)},
        )
    if len(password) > sign_in.MAX_PASSWORD_LENGTH or not sign_in.password_matches(
        password, stored
    ):
        # Not 401, which means that the session itself is gone.
        raise HTTPException(403, "That password is not right.")
    sign_in.attempt_limit.clear(address)


def _require_on(db: Session):
    current = sign_in.current(db)
    if current is None:
        raise HTTPException(409, "Sign-in is off.")
    return current


@router.get("/status", response_model=AuthStatus)
def status(request: Request, db: Session = Depends(get_db)):
    current = sign_in.current(db)
    if current is None:
        return AuthStatus(enabled=False, signed_in=False)
    signed_in = sign_in.session_of(db, request.cookies.get(SESSION_COOKIE)) is not None
    return AuthStatus(
        enabled=True,
        signed_in=signed_in,
        has_read_token=signed_in and current.read_token_hash is not None,
    )


@router.post("/login", status_code=204)
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    current = _require_on(db)
    _check_password(request, payload.password, current.password_hash)
    token, csrf = sign_in.start_session(db)
    db.commit()
    _set_cookies(response, request, token, csrf)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    session = sign_in.session_of(db, request.cookies.get(SESSION_COOKIE))
    if session is not None:
        db.delete(session)
        db.commit()
    _clear_cookies(response)


@router.post("/password", status_code=204)
def set_password(
    payload: PasswordRequest, request: Request, response: Response, db: Session = Depends(get_db)
):
    """Turns sign-in on, or changes the password. Every other browser is signed out."""
    if not sign_in.MIN_PASSWORD_LENGTH <= len(payload.password) <= sign_in.MAX_PASSWORD_LENGTH:
        raise HTTPException(
            422,
            f"The password needs {sign_in.MIN_PASSWORD_LENGTH} to "
            f"{sign_in.MAX_PASSWORD_LENGTH} characters.",
        )
    current = sign_in.current(db)
    if current is not None:
        _check_password(request, payload.current_password or "", current.password_hash)
    sign_in.set_password(db, payload.password)
    token, csrf = sign_in.start_session(db)
    db.commit()
    _set_cookies(response, request, token, csrf)


@router.post("/disable", status_code=204)
def disable(
    payload: DisableRequest, request: Request, response: Response, db: Session = Depends(get_db)
):
    current = _require_on(db)
    _check_password(request, payload.current_password, current.password_hash)
    sign_in.turn_off(db)
    db.commit()
    _clear_cookies(response)


@router.post("/read-token", response_model=ReadToken, status_code=201)
def create_read_token(db: Session = Depends(get_db)):
    """A new token for a dashboard tile, which replaces any earlier one."""
    current = _require_on(db)
    token = secrets.token_urlsafe(32)
    current.read_token_hash = sign_in.token_hash(token)
    db.commit()
    return ReadToken(token=token)


@router.delete("/read-token", status_code=204)
def delete_read_token(db: Session = Depends(get_db)):
    _require_on(db).read_token_hash = None
    db.commit()
