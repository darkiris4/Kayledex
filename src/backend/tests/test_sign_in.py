from datetime import datetime, timedelta, timezone

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import password as recover
from app.core import sign_in
from app.core.gate import CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE, guarded
from app.main import app
from app.models import SignIn, SignInSession
from tests.helpers import household

PASSWORD = "correct horse battery"


@pytest.fixture(autouse=True)
def _no_earlier_attempts():
    sign_in.attempt_limit.clear()
    yield
    sign_in.attempt_limit.clear()


def _turn_on(client) -> TestClient:
    assert client.post("/api/auth/password", json={"password": PASSWORD}).status_code == 204
    client.headers[CSRF_HEADER] = client.cookies[CSRF_COOKIE]
    return client


def _stranger() -> TestClient:
    return TestClient(app)


def _operations():
    for path, operations in app.openapi()["paths"].items():
        for method in operations:
            filled = path
            while "{" in filled:
                start, end = filled.index("{"), filled.index("}")
                filled = filled[:start] + "1" + filled[end + 1 :]
            yield method.upper(), filled


def test_sign_in_is_off_until_a_password_is_set(client):
    assert client.get("/api/auth/status").json()["enabled"] is False
    assert client.post("/api/families", json={"name": "Open"}).status_code == 201
    response = client.get("/api/families")
    assert response.status_code == 200
    assert "no-store" not in response.headers.get("cache-control", "")


def test_every_route_needs_a_session_when_on(client):
    _turn_on(client)
    stranger = _stranger()
    open_routes = {("GET", "/api/health"), ("GET", "/api/auth/status"), ("POST", "/api/auth/login")}
    operations = list(_operations())
    assert len(operations) > 100
    for method, path in operations:
        if (method, path) in open_routes:
            continue
        response = stranger.request(method, path)
        assert response.status_code == 401, f"{method} {path}: {response.status_code}"
    for path in ["/docs", "/redoc", "/openapi.json", "/api/version", "/api/unknown"]:
        assert stranger.get(path).status_code == 401, path
    assert stranger.get("/api/health").status_code == 200


def test_only_the_api_and_its_documentation_are_guarded():
    assert not guarded("/")
    assert not guarded("/settings/sign-in")
    assert not guarded("/assets/index.js")
    for route in app.routes:
        if isinstance(route, APIRoute) and route.path.startswith("/api"):
            assert route.path in ("/api/health", "/api/auth/status", "/api/auth/login") or guarded(
                route.path
            )


def test_downloads_need_a_session(client):
    family, *_ = household(client)
    _turn_on(client)
    url = f"/api/export/backup?family_id={family['id']}"
    assert _stranger().get(url).status_code == 401
    response = client.get(url)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "private, no-store"


def test_a_change_needs_the_csrf_header(client):
    _turn_on(client)
    csrf = client.headers.pop(CSRF_HEADER)
    assert client.get("/api/families").status_code == 200
    assert client.post("/api/families", json={"name": "X"}).status_code == 403
    assert client.post("/api/families", json={"name": "X"}, headers={CSRF_HEADER: "no"}).status_code == 403
    assert client.post("/api/families", json={"name": "X"}, headers={CSRF_HEADER: csrf}).status_code == 201


def test_signing_in_and_out(client, db):
    _turn_on(client)
    browser = _stranger()
    assert browser.post("/api/auth/login", json={"password": "wrong password"}).status_code == 403
    response = browser.post("/api/auth/login", json={"password": PASSWORD})
    assert response.status_code == 204
    cookie = response.headers.get_list("set-cookie")[0].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie and "secure" not in cookie
    assert browser.get("/api/families").status_code == 200

    token = browser.cookies[SESSION_COOKIE]
    stored = db.scalars(select(SignInSession.token_hash)).all()
    assert token not in stored and sign_in.token_hash(token) in stored
    assert PASSWORD not in db.scalar(select(SignIn.password_hash))

    browser.headers[CSRF_HEADER] = browser.cookies[CSRF_COOKIE]
    assert browser.post("/api/auth/logout").status_code == 204
    browser.cookies.set(SESSION_COOKIE, token)
    assert browser.get("/api/families").status_code == 401


def test_cookies_are_secure_behind_https(client):
    _turn_on(client)
    response = _stranger().post(
        "/api/auth/login", json={"password": PASSWORD}, headers={"X-Forwarded-Proto": "https"}
    )
    assert all("Secure" in cookie for cookie in response.headers.get_list("set-cookie"))


def test_an_expired_session_is_refused(client, db):
    _turn_on(client)
    session = db.scalars(select(SignInSession)).one()
    session.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    db.commit()
    assert client.get("/api/families").status_code == 401


def test_wrong_passwords_are_limited(client):
    _turn_on(client)
    browser = _stranger()
    for _ in range(sign_in.AttemptLimit.attempts):
        assert browser.post("/api/auth/login", json={"password": "no"}).status_code == 403
    response = browser.post("/api/auth/login", json={"password": PASSWORD})
    assert response.status_code == 429
    assert int(response.headers["retry-after"]) > 0
    # The limit covers changing the password too.
    body = {"password": "another password", "current_password": PASSWORD}
    assert client.post("/api/auth/password", json=body).status_code == 429


def test_changing_the_password_signs_other_browsers_out(client):
    _turn_on(client)
    other = _stranger()
    other.post("/api/auth/login", json={"password": PASSWORD})
    body = {"password": "another password"}
    assert client.post("/api/auth/password", json=body).status_code == 403
    body["current_password"] = PASSWORD
    assert client.post("/api/auth/password", json=body).status_code == 204
    assert client.get("/api/families").status_code == 200
    assert other.get("/api/families").status_code == 401


@pytest.mark.parametrize("password", ["short", "x" * 1025])
def test_a_password_has_a_length(client, password):
    assert client.post("/api/auth/password", json={"password": password}).status_code == 422
    assert client.get("/api/auth/status").json()["enabled"] is False


def test_turning_sign_in_off_needs_the_password(client):
    _turn_on(client)
    assert client.post("/api/auth/disable", json={"current_password": "no"}).status_code == 403
    assert client.post("/api/auth/disable", json={"current_password": PASSWORD}).status_code == 204
    assert _stranger().get("/api/families").status_code == 200


def test_the_read_token_reads_the_dashboard_summary_only(client):
    _, student, *_ = household(client)
    _turn_on(client)
    token = client.post("/api/auth/read-token").json()["token"]
    bearer = {"Authorization": f"Bearer {token}"}
    tile = _stranger()
    summary = f"/api/dashboard/learning?student_id={student['id']}"

    assert tile.get(summary, headers=bearer).status_code == 200
    assert tile.get(summary, headers={"Authorization": "Bearer no"}).status_code == 401
    assert tile.get("/api/students", headers=bearer).status_code == 401
    assert tile.post("/api/families", json={"name": "X"}, headers=bearer).status_code == 401
    assert client.get("/api/auth/status").json()["has_read_token"] is True

    assert client.delete("/api/auth/read-token").status_code == 204
    assert tile.get(summary, headers=bearer).status_code == 401


def test_the_read_token_is_not_widened_by_the_host_header(client):
    _turn_on(client)
    token = client.post("/api/auth/read-token").json()["token"]
    headers = {
        "Authorization": f"Bearer {token}",
        "Host": "testserver/api/dashboard/learning?",
    }

    assert _stranger().get("/api/families", headers=headers).status_code == 401


def test_a_password_that_is_not_valid_text_is_only_wrong(client):
    _turn_on(client)

    response = _stranger().post(
        "/api/auth/login",
        content=b'{"password": "\\ud800 not text"}',
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 403


def test_the_server_command_recovers_a_lost_password(client, monkeypatch):
    _turn_on(client)
    monkeypatch.setattr(recover.getpass, "getpass", lambda prompt: "a new password")
    recover.main(["set"])
    assert client.get("/api/families").status_code == 401
    assert _stranger().post("/api/auth/login", json={"password": "a new password"}).status_code == 204
    recover.main(["off"])
    assert _stranger().get("/api/families").status_code == 200


def test_a_factory_reset_keeps_the_sign_in(client, backups):
    household(client)
    _turn_on(client)
    assert client.post("/api/admin/factory-reset", json={"confirm": "RESET"}).status_code == 200
    assert client.get("/api/families").json() == []
    assert _stranger().get("/api/families").status_code == 401
