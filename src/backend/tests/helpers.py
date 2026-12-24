"""Records that many tests start from."""

from __future__ import annotations


def post(client, url: str, **body) -> dict:
    response = client.post(url, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def household(client) -> tuple[dict, dict, dict, dict]:
    family = post(client, "/api/families", name="The Test Family")
    student = post(client, "/api/students", family_id=family["id"], name="Kaylee")
    subject = post(client, "/api/subjects", family_id=family["id"], name="Math")
    school_year = post(
        client,
        "/api/school-years",
        student_id=student["id"],
        name="2026-27",
        start_date="2026-08-01",
        end_date="2027-05-31",
    )
    return family, student, subject, school_year
