"""The transcript: which records are on it, the grade point average and the PDF."""

from __future__ import annotations

from decimal import Decimal

import pytest

from app.core.config import settings as app_config
from app.reports.transcript import grade_points
from tests.helpers import curriculum, enroll, household, post


@pytest.fixture
def house(client):
    family, student, subject, _ = household(client)
    return family, student, subject


def course(client, house, name, grade=None, level=None, completed="2026-10-01",
           grade_level="10th", credit=1, **finalise):
    """A completed curriculum, finalised with a typed grade."""
    family, student, subject = house
    entry = curriculum(
        client, family, subject, name=name, grade_level=grade_level, description=f"About {name}"
    )
    enrollment = enroll(client, student, entry)
    client.post(
        f"/api/enrollments/{enrollment['id']}/review/complete",
        json={"completed_date": completed},
    )
    record = post(client, "/api/course-records", enrollment_id=enrollment["id"], title=name)
    return post(
        client,
        f"/api/course-records/{record['id']}/finalise",
        grade=grade,
        level=level,
        credit=credit,
        **finalise,
    )


def rows(client, student):
    response = client.get(f"/api/reports/transcript?student_id={student['id']}&format=csv")
    assert response.status_code == 200, response.text
    return response.text.splitlines()[1:]


def pdf_text(client, student, query=""):
    response = client.get(f"/api/reports/transcript?student_id={student['id']}{query}")
    assert response.content.startswith(b"%PDF"), response.text
    return response.content


@pytest.mark.parametrize(
    "letter, points",
    [("A+", "4"), ("A", "4"), ("A-", "3.7"), ("b+", "3.3"), ("D-", "0.7"), ("F", "0")],
)
def test_letters_have_points(letter, points):
    assert grade_points(letter) == Decimal(points)


@pytest.mark.parametrize("letter", [None, "", "Completed", "E", "Pass", "F+"])
def test_other_grades_have_none(letter):
    assert grade_points(letter) is None


def averages(client, student, db):
    from app.reports.transcript import transcript

    data = transcript(student["id"], db)
    return data["average"].unweighted, data["average"].weighted, data["total_credits"]


def test_the_average_is_weighted_by_credit_and_boosted_by_level(client, db, house):
    course(client, house, "Algebra", "A", level="honors")
    course(client, house, "History", "B", credit=0.5)
    course(client, house, "Latin", "F", level="ap")
    # Neither a grade without points nor a course without a credit counts.
    course(client, house, "Art", None)
    course(client, house, "Music", "C", credit=None)

    unweighted, weighted, credits = averages(client, house[1], db)

    # (4 + 1.5 + 0) / 2.5 and (4.5 + 1.5 + 0) / 2.5; the failed course earns nothing.
    assert (unweighted, weighted, credits) == (2.2, 2.4, 2.5)


def test_without_a_level_there_is_no_weighted_average(client, db, house):
    course(client, house, "Algebra", "A")

    assert averages(client, house[1], db) == (4.0, None, 1.0)


def test_a_level_adds_nothing_to_a_course_whose_credit_was_not_earned(client, db, house):
    course(client, house, "Chemistry", "D", level="ap", award=False)

    assert averages(client, house[1], db) == (1.0, 1.0, 0)


def test_work_below_ninth_grade_is_left_off_unless_marked(client, house):
    course(client, house, "Fractions", "A", grade_level="4th")
    course(client, house, "Early Algebra", "A", grade_level="8th", high_school_credit=True)
    course(client, house, "Ungraded", "A", grade_level=None)

    assert [row.split(",")[1] for row in rows(client, house[1])] == ["Early Algebra", "Ungraded"]


def test_records_are_grouped_under_the_year_completed_or_chosen(client, house):
    course(client, house, "Algebra", "A", completed="2026-10-01")
    earlier = course(client, house, "Biology", "B", completed="2025-05-01")
    assert [row.split(",")[0] for row in rows(client, house[1])] == ["2025", "Year"]

    url = f"/api/course-records/{earlier['id']}"
    changed = client.patch(url, json={"transcript_year": "9th grade"}).json()
    assert changed["title"] == "Biology"
    assert changed["changed_since_finalised"] is False
    assert rows(client, house[1])[0].startswith("9th grade,Biology,")

    assert client.patch(url, json={"transcript_year": " "}).json()["transcript_year"] is None


def test_the_frozen_record_is_what_is_listed(client, house):
    record = course(client, house, "Algebra", "A")
    client.patch(f"/api/course-records/{record['id']}", json={"title": "Renamed"})

    assert rows(client, house[1]) == ["Year,Algebra,Math,,A,,1.0,1.0"]


def test_the_pdf_has_a_signature_and_descriptions_only_when_asked(client, house):
    course(client, house, "Algebra", "A")

    plain = pdf_text(client, house[1])
    full = pdf_text(client, house[1], "&signature=true&descriptions=true")

    assert len(full) > len(plain)


def test_an_empty_transcript_is_still_a_document(client, house):
    pdf_text(client, house[1])


def test_a_transcript_is_archived(client, monkeypatch, tmp_path, house):
    monkeypatch.setattr(app_config, "attachments_dir", str(tmp_path))
    course(client, house, "Algebra", "A")

    report = post(
        client, "/api/archived-reports", student_id=house[1]["id"], kind="transcript"
    )

    assert (report["title"], report["filename"]) == ("Transcript", "transcript.pdf")
