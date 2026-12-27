"""The pace projection and the optional target date."""

from __future__ import annotations

from datetime import date, timedelta

import pytest

from app.curriculum.pace import project
from tests.helpers import curriculum, enroll, get_enrollment, household, post, set_lesson

# A Friday.
TODAY = date(2026, 10, 30)


def weekdays(start: date, end: date) -> list[date]:
    days = (start + timedelta(days=n) for n in range((end - start).days + 1))
    return [day for day in days if day.weekday() < 5]


def one_a_day(days: list[date]) -> dict[date, float]:
    return {day: 1 for day in days}


def test_a_lesson_a_school_day_finishes_in_as_many_school_days():
    days = weekdays(date(2026, 10, 5), TODAY)

    # Twenty lessons at five school days a week are four weeks.
    assert project(TODAY, days, one_a_day(days), 20) == TODAY + timedelta(weeks=4)


def test_a_break_does_not_slow_the_pace():
    before = weekdays(date(2026, 9, 7), date(2026, 9, 18))
    after = weekdays(date(2026, 10, 19), TODAY)

    finish = project(TODAY, before + after, one_a_day(before + after), 20)

    assert finish == TODAY + timedelta(weeks=4)


@pytest.mark.parametrize(
    "school_days, done",
    [
        # Too few days with work.
        (weekdays(date(2026, 10, 5), TODAY), {date(2026, 10, 5): 3, date(2026, 10, 6): 3}),
        # Begun too recently.
        (weekdays(date(2026, 10, 19), TODAY), one_a_day(weekdays(date(2026, 10, 19), TODAY))),
        # Nothing in the latest ten school days.
        (
            weekdays(date(2026, 9, 7), TODAY),
            one_a_day(weekdays(date(2026, 9, 7), date(2026, 9, 18))),
        ),
        ([], {}),
    ],
)
def test_too_little_recent_work_says_nothing(school_days, done):
    assert project(TODAY, school_days, done, 20) is None


def test_nothing_left_or_years_away_says_nothing():
    days = weekdays(date(2026, 10, 5), TODAY)

    assert project(TODAY, days, one_a_day(days), 0) is None
    assert project(TODAY, days, one_a_day(days), 5000) is None


@pytest.fixture
def working(client):
    """A thirty-lesson curriculum with a lesson done every third day for four weeks."""
    today = date.today()
    family, student, subject, _ = household(
        client,
        start=str(today - timedelta(days=180)),
        end=str(today + timedelta(days=180)),
    )
    entry = curriculum(client, family, subject, lesson_count=30)
    enrollment = enroll(client, student, entry, started_date=str(today - timedelta(days=40)))
    for number, ago in enumerate(range(27, -1, -3), start=1):
        set_lesson(
            client,
            enrollment,
            number,
            status="completed",
            completed_date=str(today - timedelta(days=ago)),
        )
    return family, student, subject, enrollment


def test_an_enrollment_carries_the_projection_and_target(client, working):
    enrollment = working[3]
    read = get_enrollment(client, enrollment)
    assert read["projected_date"] > str(date.today())
    assert read["target_date"] is None

    url = f"/api/enrollments/{enrollment['id']}"
    assert client.patch(url, json={"target_date": "2027-06-01"}).json()["target_date"] == "2027-06-01"
    assert client.patch(url, json={"status": "paused"}).json()["projected_date"] is None
    assert get_enrollment(client, enrollment)["target_date"] == "2027-06-01"
    assert client.patch(url, json={"target_date": None}).json()["target_date"] is None


def test_pace_can_be_turned_off(client, working):
    family, *_, enrollment = working
    client.patch(f"/api/settings?family_id={family['id']}", json={"pace_shown": False})

    read = get_enrollment(client, enrollment)

    assert (read["pace_shown"], read["projected_date"]) == (False, None)


def test_a_goal_of_hours_is_projected_from_time(client):
    today = date.today()
    family, student, subject, _ = household(
        client,
        start=str(today - timedelta(days=180)),
        end=str(today + timedelta(days=180)),
    )
    entry = curriculum(client, family, subject, tracking="goal", goal_hours=50)
    enrollment = enroll(client, student, entry, started_date=str(today - timedelta(days=40)))
    for ago in range(21, -1, -3):
        post(
            client,
            "/api/quick-log",
            student_id=student["id"],
            subject_id=subject["id"],
            enrollment_id=enrollment["id"],
            date=str(today - timedelta(days=ago)),
            duration_minutes=60,
        )

    assert get_enrollment(client, enrollment)["projected_date"] > str(today)
