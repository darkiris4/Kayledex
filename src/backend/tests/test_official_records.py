"""Finalising course records, the report card that follows them and the archive."""

from __future__ import annotations

import hashlib
import io
import zipfile
from pathlib import Path

import pytest

from app.core.config import settings as app_config
from app.core.orphans import find_orphans
from app.grading.seed import ensure_default_scale
from app.models import ArchivedReport, CourseRecordVersion, Family
from tests.helpers import curriculum, enroll, household, post, set_lesson


@pytest.fixture
def files(monkeypatch, tmp_path):
    monkeypatch.setattr(app_config, "attachments_dir", str(tmp_path))
    return tmp_path


@pytest.fixture
def finished(client, db):
    """A completed one-lesson curriculum with a course record and the standard scale."""
    family, student, subject, year = household(client)
    ensure_default_scale(db.get(Family, family["id"]), db)
    db.commit()
    entry = curriculum(client, family, subject, lessons=[{"name": "Only"}], grade_level="9th")
    enrollment = enroll(client, student, entry)
    set_lesson(client, enrollment, 1, status="completed", completed_date="2026-10-01")
    client.post(
        f"/api/enrollments/{enrollment['id']}/review/complete",
        json={"completed_date": "2026-10-02"},
    )
    record = post(client, "/api/course-records", enrollment_id=enrollment["id"])
    return family, student, subject, year, enrollment, record


def score(client, student, enrollment, earned, possible=100, name="Work"):
    return post(
        client,
        "/api/assessments",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        name=name,
        status="done",
        date="2026-09-15",
        points_earned=earned,
        points_possible=possible,
    )


def finalise(client, record, **body):
    return post(client, f"/api/course-records/{record['id']}/finalise", **body)


def read(client, student):
    (record,) = client.get(f"/api/course-records?student_id={student['id']}").json()
    return record


@pytest.mark.parametrize("earned, credit_earned", [(90, 1), (60, 1), (59.9, 0)])
def test_full_credit_is_proposed_from_the_passing_cutoff(client, finished, earned, credit_earned):
    _, student, _, _, enrollment, record = finished
    score(client, student, enrollment, earned)

    official = finalise(client, record, credit=1)["official"]

    assert official["grade_percentage"] == earned
    assert official["credit_earned"] == credit_earned
    assert official["passing_percentage"] == 60
    assert [band["letter"] for band in official["bands"]] == ["A", "B", "C", "D", "F"]


def test_the_cutoff_can_be_changed_and_the_proposal_overridden(client, finished):
    family, student, _, _, enrollment, record = finished
    score(client, student, enrollment, 65)
    (scale,) = client.get(f"/api/grade-scales?family_id={family['id']}").json()
    assert scale["passing_percentage"] == 60
    client.patch(f"/api/grade-scales/{scale['id']}", json={"passing_percentage": 70})

    assert finalise(client, record, credit=0.5)["official"]["credit_earned"] == 0
    assert finalise(client, record, credit=0.5, award=True)["official"]["credit_earned"] == 0.5


@pytest.mark.parametrize(
    "typed, percentage, letter, text, earned",
    [
        (None, None, None, "Completed", 1),
        ("95%", 95, "A", "95%", 1),
        ("40", 40, "F", "40", 0),
        ("b", None, "B", "b", 1),
        ("F", None, "F", "F", 0),
        ("Pass", None, None, "Pass", 1),
    ],
)
def test_unscored_work_takes_a_typed_grade(
    client, finished, typed, percentage, letter, text, earned
):
    official = finalise(client, finished[5], credit=1, grade=typed)["official"]

    assert (official["grade_percentage"], official["grade_letter"]) == (percentage, letter)
    assert (official["grade_text"], official["credit_earned"]) == (text, earned)


def test_a_grade_cannot_be_typed_over_scored_work(client, finished):
    _, student, _, _, enrollment, record = finished
    score(client, student, enrollment, 80)

    response = client.post(f"/api/course-records/{record['id']}/finalise", json={"grade": "A"})

    assert response.status_code == 422


def test_a_finalised_record_stays_frozen_until_finalised_again(client, finished):
    family, student, _, _, enrollment, record = finished
    work = score(client, student, enrollment, 90)
    assert finalise(client, record, credit=1)["changed_since_finalised"] is False

    client.patch(f"/api/assessments/{work['id']}", json={"points_earned": 70})
    changed = read(client, student)
    assert changed["changed_since_finalised"] is True
    assert changed["grade_percentage"] == 70
    assert changed["official"]["grade_percentage"] == 90

    again = finalise(client, record, credit=1)
    assert again["changed_since_finalised"] is False
    assert again["official"]["number"] == 2
    history = client.get(f"/api/course-records/{record['id']}/versions").json()
    assert [(v["number"], v["grade_percentage"]) for v in history] == [(2, 70), (1, 90)]


def test_a_rename_and_a_new_grade_scale_show_as_changes(client, finished):
    family, student, _, _, enrollment, record = finished
    score(client, student, enrollment, 85)
    finalise(client, record)

    client.patch(f"/api/course-records/{record['id']}", json={"title": "Algebra I"})
    assert read(client, student)["changed_since_finalised"] is True
    finalise(client, record)

    (scale,) = client.get(f"/api/grade-scales?family_id={family['id']}").json()
    client.patch(
        f"/api/grade-scales/{scale['id']}",
        json={"bands": [{"letter": "A", "min_percentage": 80}, {"letter": "F", "min_percentage": 0}]},
    )
    changed = read(client, student)
    assert changed["changed_since_finalised"] is True
    assert (changed["grade_letter"], changed["official"]["grade_letter"]) == ("A", "B")


def test_reopening_warns_and_stops_finalising_without_locking_the_record(client, finished):
    _, student, _, _, enrollment, record = finished
    finalise(client, record, credit=1)

    client.patch(f"/api/enrollments/{enrollment['id']}", json={"status": "active"})

    reopened = read(client, student)
    assert reopened["changed_since_finalised"] is True
    assert reopened["can_finalise"] is False
    url = f"/api/course-records/{record['id']}/finalise"
    assert client.post(url, json={}).status_code == 409
    assert client.get(url).status_code == 409
    assert client.delete(f"/api/course-records/{record['id']}").status_code == 204


def test_removing_a_record_removes_its_versions(client, db, finished):
    finalise(client, finished[5])

    client.delete(f"/api/course-records/{finished[5]['id']}")

    assert db.query(CourseRecordVersion).count() == 0


def card(client, year):
    response = client.get(f"/api/reports/report-card?school_year_id={year['id']}&format=csv")
    return response.text.splitlines()


def test_the_report_card_shows_the_frozen_grade_and_credit(client, finished):
    _, student, _, year, enrollment, record = finished
    work = score(client, student, enrollment, 90)
    assert card(client, year)[0] == (
        "course_name,subject_name,percentage,letter_grade,assignment_count"
    )
    finalise(client, record, credit=1)

    client.patch(f"/api/assessments/{work['id']}", json={"points_earned": 10})

    header, row = card(client, year)
    assert header.endswith(",credit")
    assert row == "9th Grade Math,Math,90.0,A,1,1.0"


def test_a_typed_grade_is_on_the_report_card(client, finished):
    finalise(client, finished[5], credit=0.5)

    assert card(client, finished[3])[1] == "9th Grade Math,Math,,Completed,0,0.5"


def archive(client, student, year):
    return post(
        client,
        "/api/archived-reports",
        student_id=student["id"],
        kind="report_card",
        school_year_id=year["id"],
    )


def test_an_archived_report_card_keeps_its_bytes_and_hash(client, db, files, finished):
    family, student, _, year, _, record = finished
    finalise(client, record, credit=1)

    report = archive(client, student, year)
    content = client.get(f"/api/archived-reports/{report['id']}/download").content

    assert content.startswith(b"%PDF")
    assert hashlib.sha256(content).hexdigest() == report["sha256"]
    assert report["title"] == "Academic Report Card, Year"
    export = client.get(f"/api/export/backup?family_id={family['id']}")
    (name,) = [
        n for n in zipfile.ZipFile(io.BytesIO(export.content)).namelist() if n != "data.json"
    ]
    assert name.startswith("archived_reports/archive-")
    assert find_orphans(db) == ([], [])

    # The file outlasts the school year it reports.
    post(
        client,
        "/api/school-years",
        student_id=student["id"],
        name="Next",
        start_date="2027-08-01",
        end_date="2028-05-31",
    )
    assert client.delete(f"/api/school-years/{year['id']}").status_code == 204
    assert client.get(f"/api/archived-reports/{report['id']}/download").content == content


def test_a_missing_archived_file_is_reported(client, db, files, finished):
    report = archive(client, finished[1], finished[3])
    (stored,) = files.iterdir()
    stored.unlink()

    rows, _ = find_orphans(db)

    assert len(rows) == 1
    assert client.get(f"/api/archived-reports/{report['id']}/download").status_code == 410


def test_deleting_an_archived_report_removes_its_file(client, files, finished):
    report = archive(client, finished[1], finished[3])

    assert client.delete(f"/api/archived-reports/{report['id']}").status_code == 204

    assert list(files.iterdir()) == []


def test_deleting_a_student_removes_records_versions_and_archives(client, db, files, finished):
    _, student, _, year, _, record = finished
    finalise(client, record, credit=1)
    archive(client, student, year)

    assert client.delete(f"/api/students/{student['id']}").status_code == 204

    assert db.query(CourseRecordVersion).count() == 0
    assert db.query(ArchivedReport).count() == 0
    assert list(Path(files).iterdir()) == []


def test_the_year_of_another_student_is_refused(client, finished):
    family = finished[0]
    other = post(client, "/api/students", family_id=family["id"], name="Robin")

    response = client.post(
        "/api/archived-reports",
        json={"student_id": other["id"], "kind": "report_card", "school_year_id": finished[3]["id"]},
    )

    assert response.status_code == 404
