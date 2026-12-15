from app.core.config import settings


def test_health(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_version(client, monkeypatch):
    monkeypatch.setattr(settings, "kayledex_version", "1.2.3")
    response = client.get("/api/version")
    assert response.status_code == 200
    assert response.json() == {"version": "1.2.3"}
