from tests.helpers import (
    curriculum,
    enroll,
    get_enrollment,
    household,
    post,
    set_lesson,
)


def _setup(client, **fields):
    family, student, subject, school_year = household(client)
    fields.setdefault("lesson_count", 5)
    entry = curriculum(client, family, subject, **fields)
    return family, student, subject, school_year, entry


def _assessment(client, student, enrollment, **fields):
    fields.setdefault("date", "2026-09-01")
    return post(
        client,
        "/api/assessments",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        name="Check",
        type="quiz",
        **fields,
    )


def test_a_student_can_have_several_active_enrollments_in_a_subject(client):
    family, student, subject, _, entry = _setup(client)
    second = curriculum(client, family, subject, name="Math Games", tracking="open")

    enroll(client, student, entry)
    enroll(client, student, second)
    enroll(client, student, entry)  # a repeat is another enrollment

    body = client.get(f"/api/enrollments?student_id={student['id']}&status=active").json()
    assert len(body) == 3


def test_status_changes_are_dated_history(client):
    *_, student, _, _, entry = _setup(client)
    enrollment = enroll(client, student, entry)

    client.patch(
        f"/api/enrollments/{enrollment['id']}",
        json={"status": "paused", "status_date": "2026-10-01", "end_reason": "Break"},
    )
    body = client.patch(
        f"/api/enrollments/{enrollment['id']}",
        json={"status": "completed", "status_date": "2027-06-15"},
    ).json()

    assert body["completed_date"] == "2027-06-15"
    assert [(e["status"], e["date"]) for e in body["status_history"]] == [
        ("active", "2026-08-01"),
        ("paused", "2026-10-01"),
        ("completed", "2027-06-15"),
    ]


def test_assessment_takes_its_subject_from_the_curriculum(client):
    _, student, subject, _, entry = _setup(client)
    enrollment = enroll(client, student, entry)

    assessment = _assessment(client, student, enrollment, lesson_number=2)

    assert assessment["subject_id"] == subject["id"]
    assert assessment["lesson_number"] == 2


def test_assessment_rejects_a_lesson_or_enrollment_that_does_not_fit(client):
    family, student, subject, _, entry = _setup(client)
    enrollment = enroll(client, student, entry)
    sibling = post(client, "/api/students", family_id=family["id"], name="Sibling")
    body = {
        "student_id": student["id"],
        "enrollment_id": enrollment["id"],
        "name": "Check",
        "date": "2026-09-01",
        "type": "quiz",
    }

    for change in ({"lesson_number": 9}, {"student_id": sibling["id"]}):
        assert client.post("/api/assessments", json={**body, **change}).status_code == 422


def test_only_an_untouched_enrollment_can_be_removed(client):
    _, student, _, _, entry = _setup(client)
    mistake = enroll(client, student, entry, start_at_lesson=3)
    worked = enroll(client, student, entry)
    set_lesson(client, worked, 1, status="completed")
    scored = enroll(client, student, entry)
    _assessment(client, student, scored)

    assert client.delete(f"/api/enrollments/{mistake['id']}").status_code == 204
    assert client.delete(f"/api/enrollments/{worked['id']}").status_code == 409
    assert client.delete(f"/api/enrollments/{scored['id']}").status_code == 409


def test_an_enrollment_with_lesson_notes_cannot_be_removed(client):
    _, student, _, _, entry = _setup(client)
    enrollment = enroll(client, student, entry)
    set_lesson(client, enrollment, 1, notes="Went well")

    assert client.delete(f"/api/enrollments/{enrollment['id']}").status_code == 409


def test_a_subject_in_use_cannot_be_removed(client):
    _, _, subject, _, _ = _setup(client)

    assert client.delete(f"/api/subjects/{subject['id']}").status_code == 409


def test_deleting_a_school_year_keeps_the_instruction_history(client):
    _, student, subject, school_year, entry = _setup(client)
    enrollment = enroll(client, student, entry)
    set_lesson(client, enrollment, 1, status="completed", completed_date="2026-09-02")
    record = post(
        client,
        "/api/quick-log",
        student_id=student["id"],
        subject_id=subject["id"],
        date="2026-09-01",
        duration_minutes=30,
    )
    post(
        client,
        "/api/school-years",
        student_id=student["id"],
        name="Next",
        start_date="2027-08-01",
        end_date="2028-05-31",
    )

    assert client.delete(f"/api/school-years/{school_year['id']}").status_code == 204

    assert client.get(f"/api/instruction-records/{record['id']}").status_code == 200
    assert get_enrollment(client, enrollment)["lessons_completed"] == 1

    # A year covering the dates again takes the days back.
    replacement = post(
        client,
        "/api/school-years",
        student_id=student["id"],
        name="Again",
        start_date="2026-08-01",
        end_date="2027-05-31",
    )
    days = client.get(f"/api/school-days?school_year_id={replacement['id']}").json()
    assert [d["date"] for d in days] == ["2026-09-01", "2026-09-02"]


def test_reports_cover_an_enrollment_in_each_year_it_spans(client):
    _, student, _, first, entry = _setup(client, lesson_count=2)
    second = post(
        client,
        "/api/school-years",
        student_id=student["id"],
        name="Next",
        start_date="2027-08-01",
        end_date="2028-05-31",
    )
    enrollment = enroll(client, student, entry)
    set_lesson(client, enrollment, 1, status="completed", completed_date="2026-09-01")
    set_lesson(client, enrollment, 2, status="completed", completed_date="2027-09-01")
    _assessment(client, student, enrollment, points_earned=9, points_possible=10)
    _assessment(
        client, student, enrollment, date="2027-09-01", points_earned=5, points_possible=10
    )
    client.patch(
        f"/api/enrollments/{enrollment['id']}",
        json={"status": "completed", "status_date": "2027-09-01"},
    )

    def report(name, year):
        url = f"/api/reports/{name}?school_year_id={year['id']}&format=csv"
        return client.get(url).text.splitlines()[1:]

    assert report("report-card", first) == ["Saxon Math,Math,90.0,A,1"]
    assert report("report-card", second) == ["Saxon Math,Math,50.0,F,1"]
    assert report("curriculum-progress", first) == ["Saxon Math,Math,1,2,50.0"]
    assert report("curriculum-progress", second) == ["Saxon Math,Math,2,2,100.0"]
    for name in ("report-card", "curriculum-progress"):
        url = f"/api/reports/{name}?school_year_id={first['id']}&format=pdf"
        assert client.get(url).content.startswith(b"%PDF")


def test_hours_are_summed_from_linked_activities(client):
    _, student, subject, _, entry = _setup(client)
    enrollment = enroll(client, student, entry)
    record = post(
        client,
        "/api/quick-log",
        student_id=student["id"],
        subject_id=subject["id"],
        date="2026-09-01",
        duration_minutes=45,
    )

    response = client.patch(
        f"/api/instruction-records/{record['id']}",
        json={"enrollment_id": enrollment["id"], "lesson_number": 1},
    )

    assert response.status_code == 200, response.text
    assert get_enrollment(client, enrollment)["minutes_logged"] == 45


def test_export_carries_the_curriculum_records(client):
    family, student, _, _, entry = _setup(client)
    enrollment = enroll(client, student, entry, start_at_lesson=2)

    data = client.get(f"/api/export/json?family_id={family['id']}").json()

    assert [c["id"] for c in data["curricula"]] == [entry["id"]]
    assert [e["id"] for e in data["enrollments"]] == [enrollment["id"]]
    assert [p["status"] for p in data["lesson_progress"]] == ["excused"]
    assert data["enrollment_status_events"][0]["status"] == "active"
    for entity in ("curricula", "enrollments", "lesson_progress"):
        response = client.get(f"/api/export/csv/{entity}?family_id={family['id']}")
        assert response.status_code == 200
        assert len(response.text.splitlines()) == 2
    backup = client.get(f"/api/export/backup?family_id={family['id']}")
    assert backup.content.startswith(b"PK")


def test_deleting_a_student_removes_their_enrollments(client):
    _, student, subject, _, entry = _setup(client)
    enrollment = enroll(client, student, entry)
    follow_up = enroll(client, student, entry, predecessor_id=enrollment["id"])
    set_lesson(client, follow_up, 1, status="completed", completed_date="2026-09-01")
    _assessment(client, student, enrollment)

    assert client.delete(f"/api/students/{student['id']}").status_code == 204

    assert client.get(f"/api/enrollments?student_id={student['id']}").json() == []
    assert client.get(f"/api/curricula/{entry['id']}").json()["in_use"] is False


def test_factory_reset_removes_the_library(client, backups):
    family, student, _, _, entry = _setup(client)
    enroll(client, student, entry)

    assert client.post("/api/admin/factory-reset", json={"confirm": "RESET"}).status_code == 200

    assert client.get("/api/curricula?include_archived=true").json() == []
    assert client.get("/api/enrollments").json() == []
