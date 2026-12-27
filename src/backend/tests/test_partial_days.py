"""The family setting for partial days applies wherever school days are counted."""

from __future__ import annotations

import uuid
from datetime import date, timedelta

import pytest

from app.compliance.evaluator import _evaluate_attendance_days
from app.core.attendance import school_days
from app.models import ComplianceRequirement, PartialDayCount, SchoolDayStatus, SchoolYear
from app.reports.service import attendance_report
from tests.helpers import household, post

TODAY = date.today()


def test_days_are_counted_by_status():
    statuses = [
        SchoolDayStatus.instructional,
        SchoolDayStatus.partial,
        SchoolDayStatus.sick,
        SchoolDayStatus.field_trip,
    ]

    assert [school_days(statuses, kind) for kind in PartialDayCount] == [2, 1.5, 1]
    assert isinstance(school_days(statuses, PartialDayCount.full), int)


@pytest.mark.parametrize("setting, days", [(None, 1), ("full", 1), ("half", 0.5), ("none", 0)])
def test_every_count_follows_the_setting(client, db, setting, days):
    family, student, subject, school_year = household(
        client,
        start=(TODAY - timedelta(days=30)).isoformat(),
        end=(TODAY + timedelta(days=30)).isoformat(),
    )
    if setting:
        response = client.patch(
            f"/api/settings?family_id={family['id']}", json={"partial_day_count": setting}
        )
        assert response.status_code == 200, response.text
    record = post(
        client,
        "/api/quick-log",
        student_id=student["id"],
        subject_id=subject["id"],
        date=TODAY.isoformat(),
        duration_minutes=60,
    )
    client.patch(f"/api/school-days/{record['school_day_id']}", json={"status": "partial"})

    dashboard = client.get(f"/api/dashboard?student_id={student['id']}").json()
    learning = client.get(f"/api/dashboard/learning?student_id={student['id']}").json()
    year = db.get(SchoolYear, uuid.UUID(school_year["id"]))
    attendance = attendance_report(year, db)
    # No shipped profile asks for a number of days, so the requirement is made here.
    _, detail = _evaluate_attendance_days(
        ComplianceRequirement(numeric_value=1), year, db
    )

    assert dashboard["this_week"]["school_days"] == days
    assert dashboard["this_year"]["instructional_days"] == days
    assert learning["week_days"] == days
    assert attendance["total_instructional_days"] == days
    assert detail == f"{days} / 1 instructional days"
    # Time logged counts whatever the day is worth.
    assert attendance["total_instructional_hours"] == 1
    assert dashboard["this_week"]["total_minutes"] == 60
