import csv
import io

import pytest

from app.core.spreadsheet import as_text, from_text
from tests.helpers import curriculum, enroll, household, post

FORMULAS = ['=HYPERLINK("http://example.org")', "+1+1", "-2+3", "@SUM(A1)", "\tx", "\rx", "＝1"]


@pytest.mark.parametrize("text", [*FORMULAS, "'=1", "''-dash", "'quoted'", "plain", "a=b", ""])
def test_text_is_the_same_after_writing_and_reading(text):
    assert from_text(as_text(text)) == text


@pytest.mark.parametrize("text", FORMULAS)
def test_a_formula_is_written_as_text(text):
    assert as_text(text) == f"'{text}"


def test_numbers_are_left_alone():
    assert as_text(-3) == -3
    assert as_text(-1.5) == -1.5
    assert as_text(None) is None


def _rows(response):
    assert response.status_code == 200, response.text
    return list(csv.DictReader(io.StringIO(response.text)))


def test_exports_and_reports_neutralise_user_text(client):
    family, student, _, school_year = household(client)
    subject = post(client, "/api/subjects", family_id=family["id"], name="=1+1")
    enrollment = enroll(client, student, curriculum(client, family, subject, lesson_count=1))
    post(
        client,
        "/api/assessments",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        subject_id=subject["id"],
        name="@cmd",
        type="test",
        date="2026-09-02",
        points_earned=8,
        points_possible=10,
    )

    subjects = _rows(client.get(f"/api/export/csv/subjects?family_id={family['id']}"))
    assert "'=1+1" in [row["name"] for row in subjects]
    assessments = _rows(client.get(f"/api/export/csv/assessments?family_id={family['id']}"))
    assert assessments[0]["name"] == "'@cmd"
    log = client.get(f"/api/reports/daily-activity-log?school_year_id={school_year['id']}&format=csv")
    cells = [cell for row in csv.reader(io.StringIO(log.text)) for cell in row]
    assert not [cell for cell in cells if cell.startswith(("=", "@"))]


def test_an_exported_lesson_list_reads_back_unchanged(client):
    family, _, subject, _ = household(client)
    lessons = [
        {
            "number": 1,
            "name": "=Equals",
            "unit": "-ing endings",
            "description": "'+ plus, already quoted",
            "assignment_templates": [{"name": "@home", "type": "test", "points_possible": 10}],
        },
        {"number": 2, "name": "'Quoted' title"},
    ]
    entry = curriculum(client, family, subject, lessons=lessons)

    text = client.get(f"/api/curricula/{entry['id']}/csv").text
    cells = [cell for row in csv.reader(io.StringIO(text)) for cell in row]
    assert not [cell for cell in cells if cell.startswith(("=", "+", "-", "@"))]
    parsed = client.post("/api/curricula/parse-lessons", json={"text": text}).json()

    for expected, read in zip(lessons, parsed, strict=True):
        for field, value in expected.items():
            assert read[field] == value
