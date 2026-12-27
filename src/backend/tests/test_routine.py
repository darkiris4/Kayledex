"""The daily routine suggests; only logged activity records what happened."""

from __future__ import annotations

from datetime import date, timedelta

import pytest

from tests.helpers import curriculum, enroll, get_enrollment, household, post

MONDAY = date(2026, 9, 7)
TUESDAY = MONDAY + timedelta(days=1)


@pytest.fixture
def home(client):
    family, student, math, year = household(client)
    reading = post(client, "/api/subjects", family_id=family["id"], name="Reading")
    return {
        "family": family,
        "student": student,
        "year": year,
        "math": math,
        "reading": reading,
    }


def item(client, home, subject="math", **fields):
    fields.setdefault("weekdays", [0, 1, 2, 3, 4])
    return post(
        client,
        "/api/routine/items",
        student_id=home["student"]["id"],
        subject_id=home[subject]["id"],
        **fields,
    )


def day(client, home, on=MONDAY):
    response = client.get(f"/api/routine/day?student_id={home['student']['id']}&date={on}")
    assert response.status_code == 200, response.text
    return response.json()


def log(client, home, subject="math", on=MONDAY, **fields):
    return post(
        client,
        "/api/quick-log",
        student_id=home["student"]["id"],
        subject_id=home[subject]["id"],
        date=on.isoformat(),
        **fields,
    )


def test_a_day_shows_its_items_by_time_then_as_arranged(client, home):
    item(client, home, activity_description="untimed")
    item(client, home, activity_description="late", start_time="13:00")
    item(client, home, activity_description="early", start_time="09:00")
    item(client, home, activity_description="tuesday", weekdays=[1])

    names = [e["item"]["activity_description"] for e in day(client, home)["items"]]

    assert names == ["early", "late", "untimed"]
    assert len(day(client, home, TUESDAY)["items"]) == 4


def test_items_can_be_edited_reordered_and_removed(client, home):
    first = item(client, home, activity_description="first")
    second = item(client, home, "reading", activity_description="second")

    edited = client.put(
        f"/api/routine/items/{first['id']}",
        json={"subject_id": home["math"]["id"], "weekdays": [4, 0, 4], "duration_minutes": 15},
    ).json()
    assert (edited["weekdays"], edited["activity_description"]) == ([0, 4], None)

    ordered = client.put(
        "/api/routine/order",
        json={"student_id": home["student"]["id"], "item_ids": [second["id"], first["id"]]},
    ).json()
    assert [i["id"] for i in ordered] == [second["id"], first["id"]]
    assert client.put(
        "/api/routine/order",
        json={"student_id": home["student"]["id"], "item_ids": [second["id"]]},
    ).status_code == 422

    assert client.delete(f"/api/routine/items/{first['id']}").status_code == 204
    assert [e["item"]["id"] for e in day(client, home)["items"]] == [second["id"]]


@pytest.mark.parametrize(
    "fields",
    [{"weekdays": []}, {"weekdays": [7]}, {"duration_minutes": 0}],
    ids=["no day", "no such day", "no time"],
)
def test_an_item_is_checked(client, home, fields):
    response = client.post(
        "/api/routine/items",
        json={
            "student_id": home["student"]["id"],
            "subject_id": home["math"]["id"],
            "weekdays": [0],
            **fields,
        },
    )
    assert response.status_code == 422


def test_a_curriculum_of_another_subject_is_refused(client, home):
    entry = curriculum(client, home["family"], home["math"], lesson_count=3)
    enrollment = enroll(client, home["student"], entry)

    response = client.post(
        "/api/routine/items",
        json={
            "student_id": home["student"]["id"],
            "subject_id": home["reading"]["id"],
            "enrollment_id": enrollment["id"],
            "weekdays": [0],
        },
    )

    assert response.status_code == 422


def test_logging_covers_one_item_and_stores_the_scheduled_time(client, home):
    morning = item(client, home, start_time="09:00", duration_minutes=30)
    afternoon = item(client, home, start_time="14:00", duration_minutes=30)

    record = log(client, home, start_time="14:00", duration_minutes=45)

    assert (record["start_time"], record["end_time"]) == ("14:00:00", "14:45:00")
    covered = {e["item"]["id"]: e["record_id"] for e in day(client, home)["items"]}
    assert covered == {morning["id"]: None, afternoon["id"]: record["id"]}


def test_an_activity_logged_by_hand_covers_the_item(client, home):
    item(client, home)
    assert day(client, home)["items"][0]["record_id"] is None

    record = log(client, home)

    assert day(client, home)["items"][0]["record_id"] == record["id"]


def test_an_item_follows_the_curriculum_used_last_and_links_no_lesson(client, home):
    family, student = home["family"], home["student"]
    older = enroll(client, student, curriculum(client, family, home["math"], name="Old", lesson_count=3))
    newer = enroll(client, student, curriculum(client, family, home["math"], name="New", lesson_count=3))
    item(client, home)
    log(client, home, on=MONDAY - timedelta(days=3), enrollment_id=older["id"])

    (entry,) = day(client, home)["items"]
    assert (entry["enrollment_id"], entry["enrollment_name"]) == (older["id"], "Old")

    named = item(client, home, enrollment_id=newer["id"])
    by_id = {e["item"]["id"]: e for e in day(client, home)["items"]}
    assert by_id[named["id"]]["enrollment_name"] == "New"

    client.patch(f"/api/enrollments/{newer['id']}", json={"status": "set_aside"})
    by_id = {e["item"]["id"]: e for e in day(client, home)["items"]}
    assert by_id[named["id"]]["enrollment_name"] == "Old"
    assert get_enrollment(client, older)["lessons_completed"] == 0


def test_an_item_whose_curriculum_is_set_aside_is_covered_by_its_fallback(client, home):
    family, student = home["family"], home["student"]
    other = enroll(client, student, curriculum(client, family, home["math"], name="Other", lesson_count=3))
    named = enroll(client, student, curriculum(client, family, home["math"], name="Named", lesson_count=3))
    item(client, home, enrollment_id=named["id"])
    client.patch(f"/api/enrollments/{named['id']}", json={"status": "set_aside"})
    (entry,) = day(client, home)["items"]
    assert entry["enrollment_id"] == other["id"]

    record = log(client, home, enrollment_id=entry["enrollment_id"])

    assert day(client, home)["items"][0]["record_id"] == record["id"]


def test_skipping_is_for_one_day_and_records_nothing(client, home):
    entry = item(client, home)
    url = f"/api/routine/items/{entry['id']}/skips/{MONDAY}"

    assert client.put(url).status_code == 204
    assert client.put(url).status_code == 204

    assert day(client, home)["items"][0]["skipped"] is True
    assert day(client, home, TUESDAY)["items"][0]["skipped"] is False
    assert client.get(f"/api/dashboard?student_id={home['student']['id']}").status_code == 200

    assert client.delete(url).status_code == 204
    assert day(client, home)["items"][0]["skipped"] is False


@pytest.mark.parametrize(
    "status, hidden",
    [("sick", True), ("holiday", True), ("vacation", True), ("field_trip", False)],
)
def test_a_day_off_has_no_routine(client, home, status, hidden):
    item(client, home)
    post(
        client,
        "/api/school-days",
        student_id=home["student"]["id"],
        school_year_id=home["year"]["id"],
        date=str(MONDAY),
        status=status,
    )

    result = day(client, home)

    assert (result["day_off"], result["has_routine"], not result["items"]) == (hidden, True, hidden)


def test_repeating_copies_the_previous_school_day_once(client, home):
    friday = MONDAY - timedelta(days=3)
    log(client, home, on=friday, activity_description="Facts", duration_minutes=20, notes="Tired")
    log(client, home, "reading", on=friday, duration_minutes=30)
    sick = log(client, home, on=MONDAY - timedelta(days=1), activity_description="Ignored")
    client.patch(f"/api/school-days/{sick['school_day_id']}", json={"status": "sick"})
    log(client, home, "reading", duration_minutes=30)
    assert day(client, home)["repeat_from"] == str(friday)

    body = {"student_id": home["student"]["id"], "date": str(MONDAY)}
    result = client.post("/api/routine/repeat", json=body).json()

    assert result == {"created_count": 1, "source_date": str(friday)}
    assert client.post("/api/routine/repeat", json=body).json()["created_count"] == 0
    assert day(client, home)["repeat_from"] is None
    records = client.get(f"/api/export/json?family_id={home['family']['id']}").json()
    copied = [r for r in records["instruction_records"] if r["activity_description"] == "Facts"]
    assert sorted(r["notes"] or "" for r in copied) == ["", "Tired"]


def test_a_subject_or_student_takes_its_routine_with_it(client, home):
    item(client, home, "reading")
    item(client, home)

    assert client.delete(f"/api/subjects/{home['reading']['id']}").status_code == 204
    assert len(day(client, home)["items"]) == 1
    assert client.delete(f"/api/students/{home['student']['id']}").status_code == 204
