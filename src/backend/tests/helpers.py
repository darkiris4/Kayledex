"""Shared setup for API tests."""

from __future__ import annotations

import base64


def post(client, url, **body):
    response = client.post(url, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def household(client, *, start="2026-08-01", end="2027-05-31"):
    family = post(client, "/api/families", name="The Test Family")
    student = post(client, "/api/students", family_id=family["id"], name="Kaylee")
    subject = post(client, "/api/subjects", family_id=family["id"], name="Math")
    school_year = post(
        client,
        "/api/school-years",
        student_id=student["id"],
        name="Year",
        start_date=start,
        end_date=end,
    )
    return family, student, subject, school_year


def curriculum(client, family, subject, **fields):
    fields.setdefault("name", "Saxon Math")
    return post(
        client, "/api/curricula", family_id=family["id"], subject_id=subject["id"], **fields
    )


def enroll(client, student, entry, **fields):
    fields.setdefault("started_date", "2026-08-01")
    return post(
        client, "/api/enrollments", student_id=student["id"], curriculum_id=entry["id"], **fields
    )


def lessons(client, enrollment):
    return client.get(f"/api/enrollments/{enrollment['id']}/lessons").json()


def set_lesson(client, enrollment, number, **fields):
    response = client.patch(
        f"/api/enrollments/{enrollment['id']}/lessons/{number}", json=fields
    )
    assert response.status_code == 200, response.text
    return response.json()


def get_enrollment(client, enrollment):
    return client.get(f"/api/enrollments/{enrollment['id']}").json()


# A one-pixel image, for uploads that have to decode.
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=="
)
