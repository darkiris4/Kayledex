from __future__ import annotations

from pydantic import BaseModel


class AuthStatus(BaseModel):
    enabled: bool
    signed_in: bool
    # Only told to a browser that is signed in.
    has_read_token: bool = False


class LoginRequest(BaseModel):
    password: str


class PasswordRequest(BaseModel):
    password: str
    # Needed once sign-in is on.
    current_password: str | None = None


class DisableRequest(BaseModel):
    current_password: str


class ReadToken(BaseModel):
    # Shown once; only its hash is kept.
    token: str
