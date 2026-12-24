from datetime import date

from tests.helpers import curriculum, enroll, household, post

URL = "/api/assessments"


def _setup(client):
    family, student, subject, school_year = household(client)
    enrollment = enroll(client, student, curriculum(client, family, subject))
    return student, enrollment, school_year


def _assign(client, student, enrollment, **fields):
    fields.setdefault("name", "Worksheet")
    return post(client, URL, student_id=student["id"], enrollment_id=enrollment["id"], **fields)


def _days(client, school_year):
    return client.get(f"/api/school-days?school_year_id={school_year['id']}").json()


def test_work_to_do_has_no_date_and_marks_no_school_day(client):
    student, enrollment, school_year = _setup(client)

    assignment = _assign(client, student, enrollment, points_possible=10)

    assert assignment["status"] == "todo"
    assert assignment["date"] is None
    assert assignment["type"] == "assignment"
    assert assignment["subject_id"] == enrollment["subject_id"]
    assert assignment["percentage"] is None
    assert _days(client, school_year) == []


def test_marking_done_dates_the_work_and_counts_the_day(client):
    student, enrollment, school_year = _setup(client)
    assignment = _assign(client, student, enrollment)

    done = client.patch(f"{URL}/{assignment['id']}", json={"status": "done"}).json()

    assert done["status"] == "done"
    assert done["date"] == date.today().isoformat()
    assert [day["date"] for day in _days(client, school_year)] == [done["date"]]

    undone = client.patch(f"{URL}/{assignment['id']}", json={"status": "todo"}).json()
    assert (undone["status"], undone["date"]) == ("todo", None)


def test_a_score_or_a_date_means_done(client):
    student, enrollment, _ = _setup(client)

    scored = _assign(client, student, enrollment, points_earned=8, points_possible=10)
    assert (scored["status"], scored["percentage"]) == ("done", 80)

    later = _assign(client, student, enrollment, points_possible=10)
    response = client.patch(
        f"{URL}/{later['id']}", json={"points_earned": 9, "date": "2026-09-03"}
    )
    assert response.status_code == 200
    assert (response.json()["status"], response.json()["date"]) == ("done", "2026-09-03")


def test_work_to_do_cannot_carry_a_score_or_a_date(client):
    student, enrollment, _ = _setup(client)
    base = {"student_id": student["id"], "enrollment_id": enrollment["id"], "name": "W"}

    for extra in ({"points_earned": 1}, {"date": "2026-09-01"}):
        response = client.post(URL, json={**base, "status": "todo", **extra})
        assert response.status_code == 422

    scored = _assign(client, student, enrollment, points_earned=1, points_possible=1)
    response = client.patch(f"{URL}/{scored['id']}", json={"status": "todo"})
    assert response.status_code == 422


def test_an_enrollment_is_required(client):
    student, enrollment, _ = _setup(client)

    response = client.post(
        URL,
        json={"student_id": student["id"], "subject_id": enrollment["subject_id"], "name": "W"},
    )
    assert response.status_code == 422

    assignment = _assign(client, student, enrollment)
    cleared = client.patch(
        f"{URL}/{assignment['id']}", json={"enrollment_id": None, "name": None}
    ).json()
    assert cleared["enrollment_id"] == enrollment["id"]
    assert cleared["name"] == "Worksheet"


def test_reports_count_only_done_work(client):
    student, enrollment, school_year = _setup(client)
    _assign(client, student, enrollment, type="test")
    query = f"school_year_id={school_year['id']}&format=csv"

    assert "Worksheet" not in client.get(f"/api/reports/daily-activity-log?{query}").text
    card = client.get(f"/api/reports/report-card?{query}").text
    assert card.splitlines()[1].endswith(",0")
    listed = client.get(f"{URL}?student_id={student['id']}&status=todo").json()
    assert [a["name"] for a in listed] == ["Worksheet"]


def test_moving_work_to_another_curriculum_drops_its_lesson(client):
    family, student, subject, _ = household(client)
    first, second = (
        enroll(client, student, curriculum(client, family, subject, name=name, lesson_count=3))
        for name in ("Book", "Drills")
    )
    assignment = _assign(client, student, first, lesson_number=2)

    moved = client.patch(f"{URL}/{assignment['id']}", json={"enrollment_id": second["id"]}).json()

    assert (moved["enrollment_id"], moved["lesson_number"]) == (second["id"], None)
