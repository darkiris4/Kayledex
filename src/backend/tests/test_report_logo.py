import pytest


@pytest.mark.parametrize("contents", [b"not an image", b"\x89PNG\r\n\x1a\n" + b"\0" * 40])
def test_report_logo_must_be_a_readable_image(client, contents):
    family = client.post("/api/families", json={"name": "The Test Family"}).json()

    resp = client.post(
        f"/api/settings/report-logo?family_id={family['id']}",
        files={"file": ("logo.png", contents, "image/png")},
    )

    assert resp.status_code == 415
