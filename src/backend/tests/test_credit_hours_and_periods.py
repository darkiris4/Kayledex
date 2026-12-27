"""Hours against a credit, reporting periods and the progress report of a period."""

from __future__ import annotations

import pytest

from app.core.config import settings as app_config
from app.models import ReportingPeriod
from tests.helpers import curriculum, enroll, get_enrollment, household, post, set_lesson


@pytest.fixture
def house(client):
    family, student, subject, year = household(client)
    entry = curriculum(client, family, subject, lessons=[{"name": "One"}, {"name": "Two"}])
    return family, student, subject, year, enroll(client, student, entry)


def period(client, family, **fields):
    body = {"name": "Fall", "start_date": "2026-09-01", "end_date": "2026-09-30", **fields}
    return post(client, "/api/reporting-periods", family_id=family["id"], **body)


def test_hours_stand_against_the_credit_of_an_official_record(client, house):
    family, _, _, _, enrollment = house
    client.post(f"/api/enrollments/{enrollment['id']}/lessons/excuse-rest")
    client.post(f"/api/enrollments/{enrollment['id']}/review/complete", json={})
    record = post(client, "/api/course-records", enrollment_id=enrollment["id"])
    assert get_enrollment(client, enrollment)["credit_hours"] is None

    post(client, f"/api/course-records/{record['id']}/finalise", credit=0.5)
    read = get_enrollment(client, enrollment)
    assert (read["credit"], read["credit_hours"]) == (0.5, 60)

    client.patch(f"/api/settings?family_id={family['id']}", json={"hours_per_credit": 150})
    assert get_enrollment(client, enrollment)["credit_hours"] == 75


@pytest.mark.parametrize("hours", [0, 1001])
def test_hours_per_credit_has_bounds(client, house, hours):
    url = f"/api/settings?family_id={house[0]['id']}"
    assert client.get(url).json()["hours_per_credit"] == 120
    assert client.patch(url, json={"hours_per_credit": hours}).status_code == 422


def rows(client, student, entry):
    response = client.get(
        f"/api/reports/progress?student_id={student['id']}"
        f"&reporting_period_id={entry['id']}&format=csv"
    )
    assert response.status_code == 200, response.text
    return response.text.splitlines()[1:]


def test_a_period_reports_what_is_dated_inside_it(client, house):
    family, student, subject, _, enrollment = house
    set_lesson(client, enrollment, 1, status="completed", completed_date="2026-09-10")
    set_lesson(client, enrollment, 2, status="completed", completed_date="2026-10-10")
    for date, minutes in (("2026-09-10", 90), ("2026-10-10", 60)):
        post(
            client,
            "/api/quick-log",
            student_id=student["id"],
            subject_id=subject["id"],
            enrollment_id=enrollment["id"],
            date=date,
            duration_minutes=minutes,
        )
    for date, earned in (("2026-09-30", 9), ("2026-10-01", 5)):
        post(
            client,
            "/api/assessments",
            student_id=student["id"],
            enrollment_id=enrollment["id"],
            name=date,
            status="done",
            date=date,
            points_earned=earned,
            points_possible=10,
        )

    (row,) = rows(client, student, period(client, family))

    # The points and time of the period, and the grade of all the work.
    assert row == "Saxon Math,Math,1,1.5,1,9.0,10.0,70.0,C"
    assert rows(client, student, period(client, family, start_date="2027-01-01", end_date="2027-02-01")) == []


def test_a_period_of_one_student_is_not_another_s(client, house):
    family, student, *_ = house
    other = post(client, "/api/students", family_id=family["id"], name="Robin")
    own = period(client, family, student_id=student["id"])

    response = client.get(
        f"/api/reports/progress?student_id={other['id']}&reporting_period_id={own['id']}"
    )

    assert response.status_code == 404


def test_a_period_cannot_end_before_it_starts(client, house):
    response = client.post(
        "/api/reporting-periods",
        json={
            "family_id": house[0]["id"],
            "name": "Backwards",
            "start_date": "2026-09-02",
            "end_date": "2026-09-01",
        },
    )

    assert response.status_code == 422


def test_a_progress_report_is_archived(client, monkeypatch, tmp_path, house):
    monkeypatch.setattr(app_config, "attachments_dir", str(tmp_path))
    family, student, *_ = house
    entry = period(client, family)

    report = post(
        client,
        "/api/archived-reports",
        student_id=student["id"],
        kind="progress",
        reporting_period_id=entry["id"],
    )

    assert report["title"] == "Progress Report, Fall"
    assert client.delete(f"/api/reporting-periods/{entry['id']}").status_code == 204
    download = client.get(f"/api/archived-reports/{report['id']}/download")
    assert download.content.startswith(b"%PDF")


def test_deleting_a_student_removes_their_periods_and_keeps_the_family_s(client, db, house):
    family, student, *_ = house
    period(client, family, student_id=student["id"])
    period(client, family, name="Shared")

    client.delete(f"/api/students/{student['id']}")

    assert [p.name for p in db.query(ReportingPeriod)] == ["Shared"]
