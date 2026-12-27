"""The flat learning summary for dashboards."""

import uuid
from datetime import date, timedelta

from sqlalchemy import event

from tests.conftest import engine
from tests.helpers import curriculum, enroll, household, post, set_lesson

TODAY = date.today()
MONDAY = TODAY - timedelta(days=TODAY.weekday())


def summary(client, student):
    response = client.get(f"/api/dashboard/learning?student_id={student['id']}")
    assert response.status_code == 200, response.text
    return response.json()


def setup(client, **year):
    family, student, subject, school_year = household(
        client,
        start=(TODAY - timedelta(days=60)).isoformat(),
        end=(TODAY + timedelta(days=60)).isoformat(),
    )
    if year:
        client.patch(f"/api/school-years/{school_year['id']}", json=year)
    return family, student, subject


def log(client, student, subject, on, minutes, enrollment=None):
    post(
        client,
        "/api/quick-log",
        student_id=student["id"],
        subject_id=subject["id"],
        enrollment_id=enrollment["id"] if enrollment else None,
        date=on.isoformat(),
        duration_minutes=minutes,
    )


def score(client, student, enrollment, earned):
    post(
        client,
        "/api/assessments",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        name="Test",
        status="done",
        date=TODAY.isoformat(),
        points_earned=earned,
        points_possible=10,
    )


def test_several_curricula_in_a_subject_keep_their_own_progress_and_grade(client):
    family, student, math = setup(client, grade="2nd")
    main = enroll(
        client, student, curriculum(client, family, math, name="Main", lesson_count=120)
    )
    supplement = enroll(
        client, student, curriculum(client, family, math, name="Supplement", lesson_count=1)
    )
    set_lesson(client, main, 1, status="completed")
    set_lesson(client, main, 2, status="mastered")
    set_lesson(client, main, 3, status="excused")
    score(client, student, supplement, 10)

    result = summary(client, student)

    assert result["expected_grade"] == "2nd"
    assert result["curricula"] == [
        {
            "subject": "Math",
            "name": "Main",
            "progress": "2 of 119 lessons",
            "grade": None,
            "grade_percentage": None,
            "summary": "2 of 119 lessons",
        },
        {
            "subject": "Math",
            "name": "Supplement",
            "progress": "0 of 1 lesson",
            "grade": "A",
            "grade_percentage": 100,
            "summary": "0 of 1 lesson · A",
        },
    ]
    assert not {"overall_grade", "overall_letter", "subjects"} & set(result)


def test_goal_and_open_curricula_report_hours(client):
    family, student, math = setup(client)
    goal = enroll(
        client,
        student,
        curriculum(client, family, math, name="Goal", tracking="goal", goal_hours=40),
    )
    open_ended = enroll(
        client, student, curriculum(client, family, math, name="Open", tracking="open")
    )
    log(client, student, math, MONDAY, 90, goal)
    log(client, student, math, MONDAY - timedelta(days=1), 600, goal)
    log(client, student, math, MONDAY, 60, open_ended)
    log(client, student, math, MONDAY - timedelta(days=7), 60, open_ended)

    result = summary(client, student)

    assert [c["progress"] for c in result["curricula"]] == [
        "11.5 of 40 hours",
        "1 hour this week",
    ]
    assert result["week_hours"] == 2.5


def test_week_counts_days_with_activity_and_only_days_that_count(client):
    family, student, math = setup(client)
    log(client, student, math, MONDAY, 30)
    log(client, student, math, MONDAY, 15)
    log(client, student, math, MONDAY + timedelta(days=1), None)
    log(client, student, math, MONDAY + timedelta(days=2), 60)
    days = client.get(
        f"/api/school-days?start={MONDAY + timedelta(days=2)}&end={MONDAY + timedelta(days=2)}"
    ).json()
    client.patch(f"/api/school-days/{days[0]['id']}", json={"status": "field_trip"})

    result = summary(client, student)

    assert (result["week_days"], result["week_hours"]) == (2, 0.8)


def test_only_active_curricula_are_listed_and_no_year_is_needed(client):
    family, student, subject, _ = household(client, start="2020-08-01", end="2021-05-31")
    entry = curriculum(client, family, subject)
    enroll(client, student, entry, status="completed")
    enroll(client, student, entry, status="planned")

    result = summary(client, student)

    assert result["expected_grade"] is None
    assert result["curricula"] == []
    assert (result["week_days"], result["week_hours"]) == (0, 0)


def test_unknown_student_is_404_and_the_old_summary_is_gone(client):
    assert client.get(f"/api/dashboard/learning?student_id={uuid.uuid4()}").status_code == 404
    paths = client.get("/openapi.json").json()["paths"]
    assert "/api/dashboard/grades" not in paths


def test_the_query_count_does_not_grow_with_the_curricula(client):
    family, student, subject, _ = household(client)
    statements: list[str] = []

    def record(conn, cursor, statement, *args):
        statements.append(statement)

    def queries() -> int:
        statements.clear()
        event.listen(engine, "before_cursor_execute", record)
        try:
            response = client.get(f"/api/dashboard/learning?student_id={student['id']}")
        finally:
            event.remove(engine, "before_cursor_execute", record)
        assert response.status_code == 200
        return len(statements)

    enroll(client, student, curriculum(client, family, subject, name="One", lesson_count=2))
    one = queries()
    for name in ("Two", "Three"):
        enroll(client, student, curriculum(client, family, subject, name=name, lesson_count=2))

    assert queries() == one
