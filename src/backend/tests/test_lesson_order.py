from tests.helpers import curriculum, enroll, get_enrollment, household, post, set_lesson


def _setup(client, **fields):
    family, student, subject, _ = household(client)
    entry = curriculum(client, family, subject, **fields)
    return student, enroll(client, student, entry)


def _lessons(client, enrollment):
    return client.get(f"/api/enrollments/{enrollment['id']}/lessons").json()


def _order(client, enrollment, numbers):
    return client.put(
        f"/api/enrollments/{enrollment['id']}/lessons/order", json={"numbers": numbers}
    )


def test_a_lesson_takes_its_definition_progress_and_work_with_it(client):
    student, enrollment = _setup(client, lesson_count=3)
    base = f"/api/enrollments/{enrollment['id']}/lessons"
    client.patch(f"{base}/1", json={"name": "Counting", "notes": "Slow start"})
    client.patch(f"{base}/2", json={"name": "Adding"})
    set_lesson(client, enrollment, 1, status="completed", completed_date="2026-09-01")
    assignment = post(
        client,
        "/api/assessments",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        lesson_number=1,
        name="Check",
        type="quiz",
    )
    activity = post(
        client,
        "/api/quick-log",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        lesson_number=2,
        date="2026-09-02",
    )

    response = _order(client, enrollment, [2, 1, 3])

    assert response.status_code == 200
    first, second, third = response.json()
    assert (first["number"], first["name"], first["status"]) == (1, "Adding", "completed")
    assert (second["name"], second["notes"]) == ("Counting", "Slow start")
    assert second["completed_date"] == "2026-09-01"
    assert third["name"] == "Lesson 3"
    assert client.get(f"/api/assessments/{assignment['id']}").json()["lesson_number"] == 2
    records = client.get(f"/api/instruction-records?student_id={student['id']}").json()
    assert [r["lesson_number"] for r in records] == [1]
    assert activity


def test_lessons_that_are_only_numbered_stay_numbered(client):
    _, enrollment = _setup(client, lesson_count=4)
    set_lesson(client, enrollment, 4, status="completed", completed_date="2026-09-01")

    assert _order(client, enrollment, [4, 1, 2, 3]).status_code == 200

    lessons = _lessons(client, enrollment)
    assert [lesson["name"] for lesson in lessons] == [f"Lesson {n}" for n in range(1, 5)]
    assert [lesson["status"] for lesson in lessons][:2] == ["completed", "not_started"]
    assert get_enrollment(client, enrollment)["lessons_total"] == 4


def test_the_numbers_in_use_do_not_change(client):
    _, enrollment = _setup(client, lesson_count=3)
    client.delete(f"/api/enrollments/{enrollment['id']}/lessons/2")

    body = _order(client, enrollment, [3, 1]).json()

    assert [lesson["number"] for lesson in body] == [1, 3]


def test_an_order_that_does_not_name_every_lesson_once_is_refused(client):
    _, enrollment = _setup(client, lesson_count=3)

    for numbers in ([1, 2], [1, 2, 2], [1, 2, 3, 4]):
        assert _order(client, enrollment, numbers).status_code == 409
