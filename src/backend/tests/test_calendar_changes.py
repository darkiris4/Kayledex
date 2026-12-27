"""Marking a run of days and moving an activity to another day."""

from __future__ import annotations

from tests.helpers import PNG, curriculum, enroll, household, lessons, post


def _days(client, school_year) -> dict[str, dict]:
    rows = client.get(f"/api/school-days?school_year_id={school_year['id']}").json()
    return {row["date"]: row for row in rows}


def _mark(client, student, start, end, status="vacation"):
    return client.put(
        "/api/school-days/range",
        json={"student_id": student["id"], "start": start, "end": end, "status": status},
    )


def test_a_range_marks_every_day_and_keeps_what_is_on_them(client):
    _, student, subject, school_year = household(client)
    record = post(
        client, "/api/quick-log", student_id=student["id"], subject_id=subject["id"],
        date="2026-09-02",
    )
    day = _days(client, school_year)["2026-09-02"]
    client.patch(f"/api/school-days/{day['id']}", json={"notes": "Kept"})

    response = _mark(client, student, "2026-09-01", "2026-09-04")

    assert response.json() == {"marked_count": 4, "outside_count": 0}
    days = _days(client, school_year)
    assert [days[d]["status"] for d in sorted(days)] == ["vacation"] * 4
    assert days["2026-09-02"]["notes"] == "Kept"
    assert client.get(f"/api/instruction-records/{record['id']}").status_code == 200


def test_days_outside_every_school_year_are_left_alone(client):
    _, student, _, school_year = household(client, start="2026-09-01", end="2027-05-31")

    response = _mark(client, student, "2026-08-30", "2026-09-02")

    assert response.json() == {"marked_count": 2, "outside_count": 2}
    assert sorted(_days(client, school_year)) == ["2026-09-01", "2026-09-02"]


def test_a_backwards_or_endless_range_is_refused(client):
    _, student, _, school_year = household(client)

    assert _mark(client, student, "2026-09-02", "2026-09-01").status_code == 422
    assert _mark(client, student, "2026-09-01", "2028-09-01").status_code == 422
    assert _days(client, school_year) == {}


def test_a_moved_activity_keeps_its_notes_and_attachments(client):
    _, student, subject, school_year = household(client)
    record = post(
        client, "/api/quick-log", student_id=student["id"], subject_id=subject["id"],
        date="2026-09-02", notes="Went well", duration_minutes=30,
    )
    client.post(
        "/api/attachments",
        data={"associated_type": "instruction_record", "associated_id": record["id"]},
        files={"file": ("sheet.png", PNG, "image/png")},
    )

    response = client.patch(
        f"/api/instruction-records/{record['id']}", json={"date": "2026-09-05"}
    )

    assert response.status_code == 200, response.text
    days = _days(client, school_year)
    assert response.json()["school_day_id"] == days["2026-09-05"]["id"]
    assert response.json()["notes"] == "Went well"
    # The day it left is still recorded.
    assert "2026-09-02" in days
    attached = client.get(
        f"/api/attachments?associated_type=instruction_record&associated_id={record['id']}"
    ).json()
    assert len(attached) == 1


def test_a_lesson_completed_by_the_activity_moves_with_it(client):
    family, student, subject, _ = household(client)
    enrollment = enroll(client, student, curriculum(client, family, subject, lesson_count=3))
    record = post(
        client, "/api/quick-log", student_id=student["id"], subject_id=subject["id"],
        enrollment_id=enrollment["id"], lesson_number=1, date="2026-09-02",
    )

    client.patch(f"/api/instruction-records/{record['id']}", json={"date": "2026-09-05"})

    assert lessons(client, enrollment)[0]["completed_date"] == "2026-09-05"


def test_an_activity_cannot_move_outside_the_school_year(client):
    _, student, subject, school_year = household(client)
    record = post(
        client, "/api/quick-log", student_id=student["id"], subject_id=subject["id"],
        date="2026-09-02",
    )

    response = client.patch(
        f"/api/instruction-records/{record['id']}", json={"date": "2030-01-01"}
    )

    assert response.status_code == 422
    assert sorted(_days(client, school_year)) == ["2026-09-02"]
