import datetime

from tests.helpers import (
    curriculum,
    enroll,
    get_enrollment,
    household,
    lessons,
    post,
    set_lesson,
)


def _setup(client, **fields):
    family, student, subject, school_year = household(client)
    fields.setdefault("lesson_count", 5)
    entry = curriculum(client, family, subject, **fields)
    return student, school_year, enroll(client, student, entry)


def test_completing_a_lesson_sets_todays_date(client):
    _, _, enrollment = _setup(client)

    assert lessons(client, enrollment)[0]["completed_date"] is None
    updated = set_lesson(client, enrollment, 1, status="completed")

    assert updated["completed_date"] == datetime.date.today().isoformat()


def test_uncompleting_clears_date(client):
    _, _, enrollment = _setup(client)
    set_lesson(client, enrollment, 1, status="completed")

    assert set_lesson(client, enrollment, 1, status="not_started")["completed_date"] is None


def test_explicit_completed_date_overrides_auto_fill(client):
    _, _, enrollment = _setup(client)

    updated = set_lesson(client, enrollment, 1, status="completed", completed_date="2026-09-05")

    assert updated["completed_date"] == "2026-09-05"


def test_mastering_a_completed_lesson_keeps_its_date(client):
    _, _, enrollment = _setup(client)
    set_lesson(client, enrollment, 1, status="completed", completed_date="2026-09-05")

    assert set_lesson(client, enrollment, 1, status="mastered")["completed_date"] == "2026-09-05"


def test_completing_lesson_marks_school_day_and_summary_flag(client):
    _, school_year, enrollment = _setup(client)

    set_lesson(client, enrollment, 1, status="completed", completed_date="2026-09-10")

    days = client.get(f"/api/school-days?school_year_id={school_year['id']}").json()
    assert [d["date"] for d in days] == ["2026-09-10"]
    summary = client.get(
        f"/api/school-days/summary?school_year_id={school_year['id']}"
        "&start=2026-09-10&end=2026-09-10"
    ).json()
    assert summary[0]["has_lesson_completed"] is True
    assert summary[0]["has_assessment"] is False


def test_progress_leaves_excused_lessons_out_and_keeps_skipped_ones(client):
    _, _, enrollment = _setup(client)
    set_lesson(client, enrollment, 1, status="completed")
    set_lesson(client, enrollment, 2, status="mastered")
    set_lesson(client, enrollment, 3, status="excused", reason="Review")
    set_lesson(client, enrollment, 4, status="skipped")

    body = get_enrollment(client, enrollment)

    assert (body["lessons_total"], body["lessons_completed"]) == (4, 2)
    assert (body["lessons_excused"], body["lessons_skipped"]) == (1, 1)
    assert body["completion_percentage"] == 50.0
    assert body["next_lesson"] == 5


def test_in_progress_lesson_is_still_the_next_one(client):
    _, _, enrollment = _setup(client)
    set_lesson(client, enrollment, 1, status="in_progress")

    body = get_enrollment(client, enrollment)

    assert body["next_lesson"] == 1
    assert body["lessons_completed"] == 0


def test_complete_through_and_excuse_range(client):
    _, school_year, enrollment = _setup(client)
    set_lesson(client, enrollment, 2, status="excused")

    client.post(f"/api/enrollments/{enrollment['id']}/lessons/complete-through", json={"number": 3})
    client.post(
        f"/api/enrollments/{enrollment['id']}/lessons/excuse",
        json={"from_number": 3, "to_number": 4, "reason": "Done elsewhere"},
    )

    assert [l["status"] for l in lessons(client, enrollment)] == [
        "completed",
        "excused",
        "completed",
        "excused",
        "not_started",
    ]
    # Lessons completed without a date mark no school day.
    assert client.get(f"/api/school-days?school_year_id={school_year['id']}").json() == []


def test_starting_at_a_lesson_excuses_the_earlier_ones(client):
    family, student, subject, _ = household(client)
    entry = curriculum(client, family, subject, lesson_count=10)

    enrollment = enroll(client, student, entry, start_at_lesson=4)

    assert (enrollment["lessons_total"], enrollment["lessons_excused"]) == (7, 3)
    assert enrollment["next_lesson"] == 4


def test_adding_and_removing_lessons_of_a_counted_structure(client):
    _, _, enrollment = _setup(client, lesson_count=3)
    added = post(client, f"/api/enrollments/{enrollment['id']}/lessons", name="Wrap up")
    assert added["number"] == 4

    assert client.delete(f"/api/enrollments/{enrollment['id']}/lessons/2").status_code == 204

    assert [(l["number"], l["name"]) for l in lessons(client, enrollment)] == [
        (1, "Lesson 1"),
        (3, "Lesson 3"),
        (4, "Wrap up"),
    ]


def test_a_lesson_with_work_cannot_be_removed(client):
    _, _, enrollment = _setup(client)
    set_lesson(client, enrollment, 1, status="completed")

    assert client.delete(f"/api/enrollments/{enrollment['id']}/lessons/1").status_code == 409
