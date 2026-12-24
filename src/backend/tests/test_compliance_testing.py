"""The testing requirement. No shipped profile has one, so these tests add a profile of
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
from tests.helpers import curriculum, enroll


@pytest.fixture
def testing_profile(db):
    profile = ComplianceProfile(
        state_code="ZZ",
        name="Testing Required",
        version="test",
        last_verified=date(2026, 1, 1),
        source_urls=[],
        disclaimer="Test profile.",
        requirements=[
            ComplianceRequirement(type=ComplianceRequirementType.testing, label="Annual test")
        ],
    )
    db.add(profile)
    db.commit()
    yield profile
    db.execute(update(SchoolYear).values(compliance_profile_id=None))
    db.delete(profile)
    db.commit()


def test_testing_requirement_counts_only_tests(client, testing_profile):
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
            "compliance_profile_id": str(testing_profile.id),
        },
    ).json()

    enrollment = enroll(client, student, curriculum(client, family, subject))

    def log(assessment_type):
        resp = client.post(
            "/api/assessments",
            json={
                "student_id": student["id"],
                "enrollment_id": enrollment["id"],
                "name": f"A {assessment_type}",
                "date": "2026-09-01",
                "type": assessment_type,
            },
        )
        assert resp.status_code == 201

    def result():
        url = f"/api/compliance/report?school_year_id={school_year['id']}"
        return client.get(url).json()["results"][0]

    for assessment_type in ("assignment", "quiz", "project", "oral", "other"):
        log(assessment_type)
    assert result()["satisfied"] is False
    assert result()["detail"] == "No tests recorded yet"

    log("test")
    assert result()["satisfied"] is True
    assert result()["detail"] == "1 test(s) recorded"
