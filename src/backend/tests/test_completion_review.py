"""The completion review, course records and next-curriculum suggestions."""

import uuid
from datetime import date

from tests.helpers import (
    curriculum,
    enroll,
    get_enrollment,
    household,
    lessons,
    post,
    set_lesson,
)

TODAY = date.today().isoformat()


def review(client, enrollment):
    response = client.get(f"/api/enrollments/{enrollment['id']}/review")
    assert response.status_code == 200, response.text
    return response.json()


def confirm(client, enrollment, **fields):
    response = client.post(f"/api/enrollments/{enrollment['id']}/review/complete", json=fields)
    assert response.status_code == 200, response.text
    return response.json()


def record(client, enrollment, **fields):
    return post(client, "/api/course-records", enrollment_id=enrollment["id"], **fields)


def unrecorded(client, student):
    return client.get(f"/api/course-records/unrecorded?student_id={student['id']}").json()


def finished(client, student, entry, **fields):
    enrollment = enroll(client, student, entry, **fields)
    confirm(client, enrollment)
    return enrollment


def test_full_progress_makes_the_review_due_without_marking_anything(client):
    family, student, subject, _ = household(client)
    entry = curriculum(client, family, subject, lesson_count=2)
    enrollment = enroll(client, student, entry)
    set_lesson(client, enrollment, 1, status="completed")
    assert get_enrollment(client, enrollment)["review_due"] is False

    set_lesson(client, enrollment, 2, status="mastered")
    due = get_enrollment(client, enrollment)
    review(client, enrollment)

    assert due["review_due"] is True
    assert due["status"] == "active"
    assert get_enrollment(client, enrollment)["completed_date"] is None
    assert client.get(f"/api/course-records?student_id={student['id']}").json() == []


def test_a_dismissed_review_returns_when_lessons_change(client):
    family, student, subject, _ = household(client)
    enrollment = enroll(client, student, curriculum(client, family, subject, lesson_count=1))
    set_lesson(client, enrollment, 1, status="completed")

    assert client.post(f"/api/enrollments/{enrollment['id']}/review/dismiss").status_code == 204
    assert get_enrollment(client, enrollment)["review_due"] is False

    set_lesson(client, enrollment, 1, status="mastered")
    assert get_enrollment(client, enrollment)["review_due"] is True


def test_goal_hours_make_the_review_due_and_no_fixed_end_never_does(client):
    family, student, subject, _ = household(client)
    goal = curriculum(client, family, subject, name="Piano", tracking="goal", goal_hours=1)
    open_ended = curriculum(client, family, subject, name="Reading", tracking="open")
    practised = enroll(client, student, goal)
    read = enroll(client, student, open_ended)
    for enrollment in (practised, read):
        post(
            client,
            "/api/quick-log",
            student_id=student["id"],
            subject_id=subject["id"],
            enrollment_id=enrollment["id"],
            date=TODAY,
            duration_minutes=60,
        )

    assert get_enrollment(client, practised)["review_due"] is True
    assert get_enrollment(client, read)["review_due"] is False


def test_finishing_early_excuses_the_rest_and_keeps_a_summary(client):
    family, student, subject, _ = household(client)
    entry = curriculum(client, family, subject, lesson_count=4)
    enrollment = enroll(client, student, entry)
    set_lesson(client, enrollment, 1, status="mastered")
    set_lesson(client, enrollment, 2, status="skipped")
    set_lesson(client, enrollment, 3, status="excused", reason="Known")
    post(
        client,
        "/api/assessments",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        name="Test",
        status="done",
        date=TODAY,
        points_earned=9,
        points_possible=10,
    )

    before = review(client, enrollment)
    assert [lesson["number"] for lesson in before["outstanding"]] == [2, 4]
    assert before["evidence"]["scored_assignments"] == 1
    assert before["evidence"]["grade_percentage"] == 90

    response = client.post(f"/api/enrollments/{enrollment['id']}/lessons/excuse-rest")
    assert response.status_code == 200
    assert [(l["status"], l["reason"]) for l in lessons(client, enrollment)] == [
        ("mastered", None),
        ("excused", "Finished early"),
        ("excused", "Known"),
        ("excused", "Finished early"),
    ]

    after = confirm(client, enrollment, completed_date="2026-12-01")
    stored = get_enrollment(client, enrollment)
    assert after["completed_date"] == "2026-12-01"
    assert stored["status"] == "completed"
    assert stored["completion_summary"] == {
        "lessons_total": 1,
        "lessons_completed": 1,
        "lessons_mastered": 1,
        "lessons_excused": 3,
        "lessons_skipped": 0,
        "lessons_outstanding": 0,
        "scored_assignments": 1,
        "grade_percentage": 90,
        "grade_letter": "A",
        "minutes_logged": 0,
    }


def test_reopening_drops_the_summary_without_reopening_the_review(client):
    family, student, subject, _ = household(client)
    enrollment = enroll(client, student, curriculum(client, family, subject, lesson_count=1))
    set_lesson(client, enrollment, 1, status="completed")
    confirm(client, enrollment)

    reopened = client.patch(
        f"/api/enrollments/{enrollment['id']}", json={"status": "active"}
    ).json()

    assert reopened["completion_summary"] is None
    assert reopened["review_due"] is False


def test_course_title_is_prefilled_from_grade_level_and_subject(client):
    family, student, subject, _ = household(client)
    titles = []
    for name, level in (("A", "1st"), ("B", "Kindergarten"), ("C", "Ungraded"), ("D", None)):
        entry = curriculum(client, family, subject, name=name, grade_level=level)
        titles.append(review(client, enroll(client, student, entry))["suggested_title"])

    assert titles == ["1st Grade Math", "Kindergarten Math", "Math", "Math"]


def test_a_course_record_needs_a_completed_curriculum_and_derives_the_rest(client):
    family, student, subject, _ = household(client)
    entry = curriculum(client, family, subject, grade_level="3rd", lesson_count=1)
    enrollment = enroll(client, student, entry)

    early = client.post("/api/course-records", json={"enrollment_id": enrollment["id"]})
    assert early.status_code == 409

    confirm(client, enrollment, completed_date="2026-11-30")
    assert [row["suggested_title"] for row in unrecorded(client, student)] == ["3rd Grade Math"]

    created = record(client, enrollment)
    assert created["title"] == "3rd Grade Math"
    assert created["completion_date"] == "2026-11-30"
    assert created["curriculum_name"] == "Saxon Math"
    assert created["grade_percentage"] is None
    assert unrecorded(client, student) == []
    again = client.post("/api/course-records", json={"enrollment_id": enrollment["id"]})
    assert again.status_code == 409

    url = f"/api/course-records/{created['id']}"
    assert client.patch(url, json={"title": "  "}).status_code == 422
    assert client.patch(url, json={"title": "Arithmetic"}).json()["title"] == "Arithmetic"
    assert client.delete(f"/api/enrollments/{enrollment['id']}").status_code == 409
    assert client.delete(url).status_code == 204
    assert len(unrecorded(client, student)) == 1


def test_a_note_records_nothing_but_itself(client):
    family, student, subject, _ = household(client)
    enrollment = enroll(client, student, curriculum(client, family, subject))
    note = post(client, "/api/subject-notes", enrollment_id=enrollment["id"], text="Reads alone")

    assert note["date"] == TODAY
    assert review(client, enrollment)["notes"] == [note]
    assert get_enrollment(client, enrollment)["status"] == "active"
    assert client.delete(f"/api/subjects/{subject['id']}").status_code == 409
    assert client.delete(f"/api/subject-notes/{note['id']}").status_code == 204


def test_suggestions_come_from_history_and_the_library(client):
    family, student, subject, _ = household(client)
    sibling = post(client, "/api/students", family_id=family["id"], name="River")
    other = post(client, "/api/subjects", family_id=family["id"], name="Art")
    books = {
        name: curriculum(client, family, subject, name=name, grade_level=level)
        for name, level in (
            ("One", "1st"),
            ("Easier", "Kindergarten"),
            ("Two", "2nd"),
            ("Three", "3rd"),
            ("Followed", "2nd"),
        )
    }
    curriculum(client, family, other, name="Drawing")

    first = finished(client, sibling, books["One"])
    enroll(client, sibling, books["Followed"], predecessor_id=first["id"])
    mine = finished(client, student, books["One"])
    offered = review(client, mine)

    assert [c["name"] for c in offered["next_from_history"]] == ["Followed"]
    assert [c["name"] for c in offered["next_from_library"]] == ["Two", "Three", "Easier"]

    started = enroll(client, student, books["Followed"], predecessor_id=mine["id"])
    assert started["predecessor_id"] == mine["id"]
    assert review(client, mine)["next_from_history"] == []


def test_history_without_a_recorded_predecessor(client):
    family, student, subject, _ = household(client)
    sibling = post(client, "/api/students", family_id=family["id"], name="River")
    one = curriculum(client, family, subject, name="One")
    two = curriculum(client, family, subject, name="Two")
    finished(client, sibling, one)
    enroll(client, sibling, two, started_date=TODAY)

    offered = review(client, finished(client, student, one))

    assert [c["name"] for c in offered["next_from_history"]] == ["Two"]


def test_deleting_a_student_removes_records_and_notes(client):
    family, student, subject, _ = household(client)
    enrollment = finished(client, student, curriculum(client, family, subject))
    record(client, enrollment)
    post(client, "/api/subject-notes", enrollment_id=enrollment["id"], text="Done")

    assert client.delete(f"/api/students/{student['id']}").status_code == 204
    assert client.delete(f"/api/subjects/{subject['id']}").status_code == 409  # library entry
    export = client.get(f"/api/export/json?family_id={family['id']}").json()
    assert export["course_records"] == [] and export["subject_notes"] == []


def test_export_carries_records_and_notes(client):
    family, student, subject, _ = household(client)
    enrollment = finished(client, student, curriculum(client, family, subject))
    created = record(client, enrollment, title="Arithmetic")
    post(client, "/api/subject-notes", enrollment_id=enrollment["id"], text="Done")

    export = client.get(f"/api/export/json?family_id={family['id']}").json()

    assert [r["id"] for r in export["course_records"]] == [created["id"]]
    assert [n["text"] for n in export["subject_notes"]] == ["Done"]
    assert uuid.UUID(export["enrollments"][0]["id"]) == uuid.UUID(enrollment["id"])
    assert export["enrollments"][0]["completion_summary"]["lessons_total"] == 0


def test_unknown_ids_return_404(client):
    missing = uuid.uuid4()
    assert client.get(f"/api/enrollments/{missing}/review").status_code == 404
    assert client.delete(f"/api/course-records/{missing}").status_code == 404
    assert client.delete(f"/api/subject-notes/{missing}").status_code == 404
