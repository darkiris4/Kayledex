def test_new_family_has_an_active_grade_scale(client):
    family = client.post("/api/families", json={"name": "The Test Family"}).json()

    scales = client.get(f"/api/grade-scales?family_id={family['id']}").json()
    assert [s["name"] for s in scales] == ["Standard"]

    settings = client.get(f"/api/settings?family_id={family['id']}").json()
    assert settings["active_grade_scale_id"] == scales[0]["id"]
