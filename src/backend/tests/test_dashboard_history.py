"""The recent days shown on the Today screen."""

from __future__ import annotations

from datetime import date, timedelta

from tests.helpers import household, post

TODAY = date.today()


def test_recent_days_with_activity_newest_first(client):
    family, student, math, _ = household(
        client,
        start=(TODAY - timedelta(days=60)).isoformat(),
        end=(TODAY + timedelta(days=60)).isoformat(),
    )
    art = post(client, "/api/subjects", family_id=family["id"], name="Art")

    def log(ago: int, subject, minutes):
        post(
            client,
            "/api/quick-log",
            student_id=student["id"],
            subject_id=subject["id"],
            date=(TODAY - timedelta(days=ago)).isoformat(),
            duration_minutes=minutes,
        )

    log(0, math, 10)  # today is not history
    log(1, math, 20)
    log(1, art, None)
    log(1, math, 5)
    for ago in (3, 5, 8):
        log(ago, art, 15)

    url = f"/api/dashboard/history?student_id={student['id']}"
    history = client.get(f"{url}&days=3").json()

    assert [d["date"] for d in history] == [
        (TODAY - timedelta(days=ago)).isoformat() for ago in (1, 3, 5)
    ]
    assert history[0] == {
        "date": (TODAY - timedelta(days=1)).isoformat(),
        "status": "instructional",
        "activity_count": 3,
        "total_minutes": 25,
        "subjects": ["Art", "Math"],
    }
    assert len(client.get(url).json()) == 4
