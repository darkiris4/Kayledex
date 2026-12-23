"""Evaluator behaviour that no shipped profile exercises. These tests add a profile of
their own and remove it again: compliance tables are not cleared between tests.
"""

from datetime import date

import pytest
from sqlalchemy import update

from app.models import (
    ComplianceProfile,
    ComplianceRequirement,
    ComplianceRequirementType,
    SchoolYear,
)


@pytest.fixture
def profile(db):
    profile = ComplianceProfile(
        state_code="ZZ",
        name="Evaluator Test",
        version="test",
        last_verified=date(2026, 1, 1),
        source_urls=[],
        disclaimer="Test profile.",
        requirements=[
            ComplianceRequirement(type=ComplianceRequirementType.other, label="Notice of intent"),
            ComplianceRequirement(
                type=ComplianceRequirementType.other,
                label="Annual evaluation",
                description="File with the district.",
            ),
            ComplianceRequirement(
                type=ComplianceRequirementType.attendance_hours,
                label="Instructional hours",
                numeric_value=2,
            ),
        ],
    )
    db.add(profile)
    db.commit()
    yield profile
    db.execute(update(SchoolYear).values(compliance_profile_id=None))
    db.delete(profile)
    db.commit()


@pytest.fixture
def enrolled(client, profile):
    family = client.post("/api/families", json={"name": "The Test Family"}).json()
    student = client.post(
        "/api/students", json={"family_id": family["id"], "name": "Kaylee"}
    ).json()
    subject = client.post(
        "/api/subjects", json={"family_id": family["id"], "name": "Math"}
    ).json()
    school_year = client.post(
        "/api/school-years",
        json={
            "student_id": student["id"],
            "name": "2026-2027",
            "start_date": "2026-08-01",
            "end_date": "2027-05-31",
            "compliance_profile_id": str(profile.id),
        },
    ).json()
    return student, subject, school_year


def _results(client, school_year):
    url = f"/api/compliance/report?school_year_id={school_year['id']}"
    return {r["label"]: r for r in client.get(url).json()["results"]}


def test_unevaluated_requirements_are_not_satisfied(client, enrolled):
    _, _, school_year = enrolled
    results = _results(client, school_year)

    assert results["Notice of intent"]["satisfied"] is None
    assert results["Notice of intent"]["detail"] == "Not evaluated automatically."
    assert results["Annual evaluation"]["satisfied"] is None
    assert results["Annual evaluation"]["detail"] == (
        "Not evaluated automatically. File with the district."
    )


def test_hours_count_the_same_days_as_the_attendance_report(client, enrolled):
    student, subject, school_year = enrolled
    for day, status in (
        ("2026-09-01", "instructional"),
        ("2026-09-02", "partial"),
        ("2026-09-03", "sick"),
        ("2026-09-04", "holiday"),
    ):
        resp = client.post(
            "/api/school-days",
            json={"school_year_id": school_year["id"], "date": day, "status": status},
        )
        assert resp.status_code == 201
        resp = client.post(
            "/api/quick-log",
            json={
                "student_id": student["id"],
                "subject_id": subject["id"],
                "date": day,
                "duration_minutes": 30,
            },
        )
        assert resp.status_code == 201

    result = _results(client, school_year)["Instructional hours"]
    assert result["satisfied"] is False
    assert result["detail"] == "1.0 / 2.00 instructional hours"

    csv = client.get(
        f"/api/reports/attendance?school_year_id={school_year['id']}&format=csv"
    ).text
    assert "2026-09-03,sick,30" in csv  # logged, but outside the hours total
