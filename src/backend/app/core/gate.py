"""Refuses requests from browsers that have not signed in, while sign-in is on.

It stands in front of every route rather than being declared by each, so that a route
added later is covered without doing anything."""

from __future__ import annotations

import hmac
from contextlib import contextmanager

from starlette.concurrency import run_in_threadpool
from starlette.datastructures import MutableHeaders
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.core import sign_in
from app.core.db import get_db

SESSION_COOKIE = "kayledex_session"
CSRF_COOKIE = "kayledex_csrf"
CSRF_HEADER = "x-kayledex-csrf"

# Needed before signing in, or by the container's health check.
_OPEN_PATHS = {"/api/health", "/api/auth/status", "/api/auth/login"}
# The generated API documentation, which is outside /api.
_DOCUMENTATION = ("/docs", "/redoc", "/openapi.json")
# What the read-only token may read: the summary a dashboard tile shows.
_TOKEN_PATHS = {"/api/dashboard/learning"}
_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def guarded(path: str) -> bool:
    if path.startswith(_DOCUMENTATION):
        return True
    return path.startswith("/api/") and path not in _OPEN_PATHS


class SignInGate:
    def __init__(self, app, application) -> None:
        self.app = app
        self.application = application

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or not guarded(scope["path"]):
            await self.app(scope, receive, send)
            return

        request = Request(scope)
        enabled, refusal = await run_in_threadpool(self._check, request)
        if refusal is not None:
            await refusal(scope, receive, send)
            return

        async def private(message):
            # Records read while signed in are not left in the browser's cache.
            if enabled and message["type"] == "http.response.start":
                MutableHeaders(scope=message)["Cache-Control"] = "private, no-store"
            await send(message)

        await self.app(scope, receive, private)

    def _check(self, request: Request) -> tuple[bool, JSONResponse | None]:
        """Whether sign-in is on, and the answer to give instead if the request is not
        allowed."""
        provider = self.application.dependency_overrides.get(get_db, get_db)
        with contextmanager(provider)() as db:
            current = sign_in.current(db)
            if current is None:
                return False, None

            # The path the routes are matched on. The request's URL is also built from
            # the Host header, which the sender chooses.
            method, path = request.method, request.scope["path"]
            scheme, _, token = request.headers.get("authorization", "").partition(" ")
            if (
                scheme.lower() == "bearer"
                and current.read_token_hash
                and method in ("GET", "HEAD")
                and path in _TOKEN_PATHS
                and hmac.compare_digest(sign_in.token_hash(token), current.read_token_hash)
            ):
                return True, None

            session = sign_in.session_of(db, request.cookies.get(SESSION_COOKIE))
            if session is None:
                return True, _refuse(401, "Sign in to Kayledex first.")
            sent = request.headers.get(CSRF_HEADER, "")
            if method not in _SAFE_METHODS and not hmac.compare_digest(
                sent.encode(), session.csrf_token.encode()
            ):
                return True, _refuse(403, "This request could not be verified. Reload and try again.")
            return True, None


def _refuse(status: int, detail: str) -> JSONResponse:
    return JSONResponse({"detail": detail}, status_code=status)
