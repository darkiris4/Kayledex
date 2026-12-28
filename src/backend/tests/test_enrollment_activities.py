"""The activities listed on a curriculum."""

import uuid

from tests.helpers import curriculum, enroll, household, post


def _setup(client):
    family, student, subject, _ = household(client)
    entry = curriculum(client, family, subject, lesson_count=5)
    return family, student, subject, enroll(client, student, entry)


def _log(client, student, date, **fields):
    return post(client, "/api/quick-log", student_id=student["id"], date=date, **fields)


def _listed(client, enrollment):
    response = client.get(f"/api/enrollments/{enrollment['id']}/activities")
    assert response.status_code == 200
    return response.json()


def test_the_activities_of_a_curriculum_are_listed_latest_first(client):
    _, student, subject, enrollment = _setup(client)
    linked = {"enrollment_id": enrollment["id"]}
    _log(client, student, "2026-09-02", duration_minutes=30, activity_description="Second", **linked)
    _log(client, student, "2026-09-01", duration_minutes=45, activity_description="First", **linked)
    _log(client, student, "2026-09-02", lesson_number=2, **linked)
    _log(client, student, "2026-09-03", subject_id=subject["id"], duration_minutes=20)

    listed = _listed(client, enrollment)

    assert [
        (a["date"], a["activity_description"], a["lesson_number"], a["duration_minutes"])
        for a in listed
    ] == [
        ("2026-09-02", None, 2, None),
        ("2026-09-02", "Second", None, 30),
        ("2026-09-01", "First", None, 45),
    ]
    assert all(a["counted"] for a in listed)


def test_only_the_activities_of_that_curriculum_are_listed(client):
    family, student, subject, enrollment = _setup(client)
    other = enroll(client, student, curriculum(client, family, subject, name="Another"))
    _log(client, student, "2026-09-01", enrollment_id=enrollment["id"], duration_minutes=30)
    _log(client, student, "2026-09-01", enrollment_id=other["id"], duration_minutes=45)

    assert [a["duration_minutes"] for a in _listed(client, enrollment)] == [30]
    assert [a["duration_minutes"] for a in _listed(client, other)] == [45]


def test_the_counted_time_listed_adds_up_to_the_total(client):
    _, student, _, enrollment = _setup(client)
    linked = {"enrollment_id": enrollment["id"]}
    _log(client, student, "2026-09-01", duration_minutes=30, **linked)
    sick = _log(client, student, "2026-09-02", duration_minutes=45, **linked)
    _log(client, student, "2026-09-03", duration_minutes=15, **linked)
    client.patch(f"/api/school-days/{sick['school_day_id']}", json={"status": "sick"})

    counted = sum(a["duration_minutes"] for a in _listed(client, enrollment) if a["counted"])
    total = client.get(f"/api/enrollments?student_id={student['id']}").json()

    assert counted == 45
    assert [e["minutes_logged"] for e in total] == [counted]


def test_time_on_a_day_without_instruction_is_listed_as_not_counted(client):
    _, student, _, enrollment = _setup(client)
    record = _log(
        client, student, "2026-09-01", enrollment_id=enrollment["id"], duration_minutes=30
    )
    response = client.patch(f"/api/school-days/{record['school_day_id']}", json={"status": "sick"})
    assert response.status_code == 200

    assert [a["counted"] for a in _listed(client, enrollment)] == [False]


def test_an_unknown_enrollment_is_not_found(client):
    assert client.get(f"/api/enrollments/{uuid.uuid4()}/activities").status_code == 404
