import pytest


@pytest.mark.parametrize(
    "request_args",
    [
        {},
        {"json": {}},
        {"json": {"confirm": "yes"}},
        {"content": '{"confirm": "RESET"}'},
        {"content": '{"confirm": "RESET"}', "headers": {"Content-Type": "text/plain"}},
    ],
    ids=["no body", "no value", "wrong value", "no content type", "not sent as JSON"],
)
def test_factory_reset_without_confirmation_erases_nothing(client, request_args):
    client.post("/api/families", json={"name": "The Test Family"})

    resp = client.post("/api/admin/factory-reset", **request_args)
    assert resp.status_code in (400, 422)

    assert [f["name"] for f in client.get("/api/families").json()] == ["The Test Family"]


def test_factory_reset_wipes_data_but_keeps_compliance_profiles(client):
    family = client.post("/api/families", json={"name": "The Test Family"}).json()
    client.post("/api/students", json={"family_id": family["id"], "name": "Kaylee"})

    profiles_before = client.get("/api/compliance/profiles").json()

    resp = client.post("/api/admin/factory-reset", json={"confirm": "RESET"})
    assert resp.status_code == 204

    assert client.get("/api/families").json() == []
    assert client.get(f"/api/students?family_id={family['id']}").json() == []

    profiles_after = client.get("/api/compliance/profiles").json()
    assert [p["state_code"] for p in profiles_after] == [p["state_code"] for p in profiles_before]
