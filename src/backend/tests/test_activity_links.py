"""Logged activities linked to a curriculum and lesson."""

import csv
import io
from datetime import date, timedelta

from tests.helpers import (
    curriculum,
    enroll,
    get_enrollment,
    household,
    lessons,
    post,
    set_lesson,
)

RECORDS = "/api/instruction-records"


def _setup(client, **fields):
    family, student, subject, school_year = household(client)
    entry = curriculum(client, family, subject, lesson_count=5)
    enrollment = enroll(client, student, entry, **fields)
    return family, student, subject, school_year, enrollment


def _log(client, student, **fields):
    fields.setdefault("date", "2026-09-01")
    return post(client, "/api/quick-log", student_id=student["id"], **fields)


def _lesson(client, enrollment, number):
    lesson = lessons(client, enrollment)[number - 1]
    return lesson["status"], lesson["completed_date"]


def _default(client, student, subject):
    url = f"/api/quick-log/default?student_id={student['id']}&subject_id={subject['id']}"
    return client.get(url).json()["enrollment_id"]


def test_a_lesson_implies_the_subject_and_is_completed_on_the_activity_date(client):
    _, student, subject, _, enrollment = _setup(client)

    record = _log(client, student, enrollment_id=enrollment["id"], lesson_number=1)

    assert record["subject_id"] == subject["id"]
    assert (record["enrollment_id"], record["lesson_number"]) == (enrollment["id"], 1)
    assert _lesson(client, enrollment, 1) == ("completed", "2026-09-01")

    assert client.delete(f"{RECORDS}/{record['id']}").status_code == 204
    assert _lesson(client, enrollment, 1) == ("completed", "2026-09-01")


def test_only_a_completed_activity_with_a_lesson_completes_it(client):
    _, student, _, _, enrollment = _setup(client)

    _log(client, student, enrollment_id=enrollment["id"])
    record = _log(
        client, student, enrollment_id=enrollment["id"], lesson_number=1, completed=False
    )
    assert _lesson(client, enrollment, 1) == ("not_started", None)

    client.patch(f"{RECORDS}/{record['id']}", json={"completed": True})
    assert _lesson(client, enrollment, 1) == ("completed", "2026-09-01")

    # Editing anything else leaves the lesson as the parent last set it.
    set_lesson(client, enrollment, 1, status="not_started")
    client.patch(f"{RECORDS}/{record['id']}", json={"notes": "Again"})
    assert _lesson(client, enrollment, 1) == ("not_started", None)


def test_a_lesson_already_done_keeps_its_date(client):
    _, student, _, _, enrollment = _setup(client)
    set_lesson(client, enrollment, 2, status="mastered", completed_date="2026-08-20")

    _log(client, student, enrollment_id=enrollment["id"], lesson_number=2)

    assert _lesson(client, enrollment, 2) == ("mastered", "2026-08-20")


def test_a_curriculum_of_another_subject_is_rejected(client):
    family, student, _, _, enrollment = _setup(client)
    other = post(client, "/api/subjects", family_id=family["id"], name="Art")
    base = {"student_id": student["id"], "date": "2026-09-01"}

    for body in (
        {"subject_id": other["id"], "enrollment_id": enrollment["id"]},
        {"subject_id": other["id"], "lesson_number": 1},
        {},
    ):
        assert client.post("/api/quick-log", json={**base, **body}).status_code == 422


def test_an_old_activity_can_be_linked_and_relinked(client):
    family, student, subject, _, enrollment = _setup(client)
    second = enroll(client, student, curriculum(client, family, subject, name="Drills",
                                                lesson_count=3))
    record = _log(client, student, subject_id=subject["id"], duration_minutes=30)
    url = f"{RECORDS}/{record['id']}"

    linked = client.patch(url, json={"enrollment_id": enrollment["id"], "lesson_number": 3})
    assert linked.status_code == 200
    assert _lesson(client, enrollment, 3) == ("completed", "2026-09-01")

    moved = client.patch(url, json={"enrollment_id": second["id"]}).json()
    assert moved["lesson_number"] is None

    unlinked = client.patch(url, json={"enrollment_id": None, "subject_id": None}).json()
    assert (unlinked["enrollment_id"], unlinked["subject_id"]) == (None, subject["id"])


def test_hours_add_up_by_curriculum_and_subject_on_days_that_count(client):
    _, student, subject, school_year, enrollment = _setup(client)
    _log(client, student, enrollment_id=enrollment["id"], duration_minutes=30)
    _log(client, student, subject_id=subject["id"], duration_minutes=15)
    sick = _log(
        client, student, enrollment_id=enrollment["id"], duration_minutes=60, date="2026-09-02"
    )
    client.patch(f"/api/school-days/{sick['school_day_id']}", json={"status": "sick"})

    assert get_enrollment(client, enrollment)["minutes_logged"] == 30
    url = f"/api/reports/subject-activity?school_year_id={school_year['id']}&format=csv"
    rows = list(csv.DictReader(io.StringIO(client.get(url).text)))
    assert [(r["curriculum_name"], r["total_minutes"], r["activity_count"]) for r in rows] == [
        ("All curricula", "45", "3"),
        ("Saxon Math", "30", "2"),
        ("No curriculum", "15", "1"),
    ]


def test_the_default_is_the_active_curriculum_used_most_recently(client):
    family, student, subject, _, first = _setup(client)
    assert _default(client, student, subject) == first["id"]

    newer = enroll(
        client,
        student,
        curriculum(client, family, subject, name="Drills"),
        started_date="2026-08-15",
    )
    assert _default(client, student, subject) == newer["id"]

    _log(client, student, enrollment_id=first["id"])
    assert _default(client, student, subject) == first["id"]

    client.patch(f"/api/enrollments/{first['id']}", json={"status": "paused"})
    assert _default(client, student, subject) == newer["id"]

    client.patch(f"/api/enrollments/{newer['id']}", json={"status": "set_aside"})
    assert _default(client, student, subject) is None


def test_catching_up_links_the_curriculum_and_no_lesson(client):
    _, student, _, _, enrollment = _setup(client)

    result = post(
        client,
        "/api/quick-log/bulk",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        start_date="2026-08-03",
        end_date="2026-08-07",
        weekdays=[0, 1, 2, 3, 4],
    )

    assert result["created_count"] == 5
    assert get_enrollment(client, enrollment)["lessons_completed"] == 0


def test_past_activities_link_only_where_one_curriculum_was_in_use(client):
    family, student, subject, _, first = _setup(client)
    start = date.fromisoformat("2026-09-10")
    early = _log(client, student, subject_id=subject["id"], date="2026-09-01")
    both = _log(client, student, subject_id=subject["id"], date=start.isoformat())
    before = _log(
        client, student, subject_id=subject["id"], date=(date(2026, 8, 1)).isoformat()
    )
    client.patch(f"/api/enrollments/{first['id']}", json={"started_date": "2026-08-03"})
    enroll(
        client,
        student,
        curriculum(client, family, subject, name="Drills"),
        started_date=(start - timedelta(days=1)).isoformat(),
    )

    preview = client.get(f"{RECORDS}/past-links?student_id={student['id']}").json()

    assert [(p["record_id"], p["enrollment_id"]) for p in preview] == [(early["id"], first["id"])]
    assert client.get(f"{RECORDS}/{early['id']}").json()["enrollment_id"] is None

    applied = client.post(
        f"{RECORDS}/past-links",
        json={
            "student_id": student["id"],
            "record_ids": [early["id"], both["id"], before["id"]],
        },
    ).json()
    assert applied == {"linked_count": 1}
    linked = client.get(f"{RECORDS}/{early['id']}").json()
    assert (linked["enrollment_id"], linked["lesson_number"]) == (first["id"], None)
    assert client.get(f"{RECORDS}/{both['id']}").json()["enrollment_id"] is None
