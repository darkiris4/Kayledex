"""A null sent for a field that requires a value leaves it unchanged."""

from __future__ import annotations

import pytest

from tests.helpers import household, post


@pytest.fixture
def rows(client):
    family, student, subject, school_year = household(client)
    day = post(
        client,
        "/api/school-days",
        school_year_id=school_year["id"],
        date="2026-09-01",
        status="instructional",
    )
    return {
        "settings": f"/api/settings?family_id={family['id']}",
        "family": f"/api/families/{family['id']}",
        "student": f"/api/students/{student['id']}",
        "subject": f"/api/subjects/{subject['id']}",
        "school_year": f"/api/school-years/{school_year['id']}",
        "school_day": f"/api/school-days/{day['id']}",
    }


REQUIRED = {
    "settings": [
        "time_tracking_mode",
        "curriculum_tracking_enabled",
        "partial_day_count",
        "report_branding_enabled",
    ],
    "family": ["name"],
    "student": ["name", "active"],
    "subject": ["name", "active"],
    "school_year": [
        "name",
        "start_date",
        "end_date",
        "active",
        "track_instructional_days",
        "track_instructional_hours",
    ],
    "school_day": ["status"],
}


@pytest.mark.parametrize(
    ("resource", "field"), [(r, f) for r, fields in REQUIRED.items() for f in fields]
)
def test_a_null_for_a_required_field_is_ignored(client, rows, resource, field):
    before = client.patch(rows[resource], json={}).json()

    response = client.patch(rows[resource], json={field: None})

    assert response.status_code == 200, response.text
    assert response.json()[field] == before[field]


def test_a_null_still_clears_an_optional_field(client, rows):
    client.patch(rows["settings"], json={"report_footer_text": "Footer"})

    response = client.patch(rows["settings"], json={"report_footer_text": None})

    assert response.json()["report_footer_text"] is None
