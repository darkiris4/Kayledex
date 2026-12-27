"""The graduation plan: credits by subject from official course records."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.models import GraduationCategory, graduation_category_subjects
from tests.helpers import curriculum, enroll, household, post


@pytest.fixture
def house(client):
    family, student, math, _ = household(client)
    science = post(client, "/api/subjects", family_id=family["id"], name="Science")
    return family, student, math, science


def finished(client, house, subject, name, credit=1, grade="A", level="10th"):
    family, student, *_ = house
    entry = curriculum(client, family, subject, name=name, grade_level=level)
    enrollment = enroll(client, student, entry)
    client.post(
        f"/api/enrollments/{enrollment['id']}/review/complete",
        json={"completed_date": "2026-10-01"},
    )
    record = post(client, "/api/course-records", enrollment_id=enrollment["id"], title=name)
    post(client, f"/api/course-records/{record['id']}/finalise", credit=credit, grade=grade)


def add(client, house, name, credits, *subjects):
    return post(
        client,
        "/api/graduation-plan/categories",
        student_id=house[1]["id"],
        name=name,
        credits=credits,
        subject_ids=[s["id"] for s in subjects],
    )


def plan(client, house):
    return client.get(f"/api/graduation-plan?student_id={house[1]['id']}").json()


def test_credit_earned_counts_under_the_category_of_its_subject(client, house):
    family, student, math, science = house
    add(client, house, "Mathematics", 3, math)
    finished(client, house, math, "Algebra")
    finished(client, house, math, "Geometry", credit=0.5)
    finished(client, house, math, "Failed", grade="F")
    finished(client, house, math, "Fractions", level="4th")
    finished(client, house, science, "Biology")
    entry = curriculum(client, family, math, name="Trigonometry")
    enroll(client, student, entry)

    result = plan(client, house)

    (category,) = result["categories"]
    assert (category["earned"], category["remaining"]) == (1.5, 1.5)
    assert [c["title"] for c in category["courses"]] == ["Algebra", "Geometry"]
    assert category["in_progress"] == ["Trigonometry"]
    assert [c["title"] for c in result["unplanned"]] == ["Biology"]
    assert result["years"] == [{"name": "Year", "earned": 2.5}]
    assert (result["required"], result["earned"]) == (3, 1.5)


def test_credit_beyond_a_category_does_not_fill_another(client, house):
    _, _, math, science = house
    add(client, house, "Mathematics", 0.5, math)
    add(client, house, "Science", 2, science)
    finished(client, house, math, "Algebra")

    result = plan(client, house)

    assert (result["required"], result["earned"]) == (2.5, 0.5)
    assert result["categories"][0]["remaining"] == 0


def test_a_subject_counts_in_one_category(client, house):
    _, student, math, science = house
    add(client, house, "Mathematics", 3, math)
    body = {"student_id": student["id"], "name": "Again", "credits": 1, "subject_ids": [math["id"]]}

    assert client.post("/api/graduation-plan/categories", json=body).status_code == 409


def test_a_category_is_changed_and_removed(client, db, house):
    _, _, math, science = house
    created = add(client, house, "Mathematics", 3, math)
    url = f"/api/graduation-plan/categories/{created['categories'][0]['id']}"

    changed = client.put(
        url, json={"name": "STEM", "credits": 6, "subject_ids": [math["id"], science["id"]]}
    ).json()
    assert len(changed["categories"][0]["subject_ids"]) == 2

    assert client.delete(url).status_code == 204
    assert db.query(GraduationCategory).count() == 0
    assert db.execute(select(graduation_category_subjects)).all() == []


def test_deleting_a_student_removes_the_plan(client, db, house):
    add(client, house, "Mathematics", 3, house[2])

    assert client.delete(f"/api/students/{house[1]['id']}").status_code == 204

    assert db.query(GraduationCategory).count() == 0


def test_a_subject_only_a_plan_names_can_be_removed(client, house):
    add(client, house, "Science", 2, house[3])

    assert client.delete(f"/api/subjects/{house[3]['id']}").status_code == 204

    assert plan(client, house)["categories"][0]["subject_ids"] == []
