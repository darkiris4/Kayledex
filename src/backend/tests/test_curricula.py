from tests.helpers import curriculum, enroll, get_enrollment, household, lessons, set_lesson

CSV = """number,unit,name,description,estimated_minutes,assignments
1,Unit A,"Counting, to ten",,20,Worksheet 1:assignment:10|Quiz
2,Unit A,Addition,Sums,,
"""


def _update(client, entry, **fields):
    response = client.patch(f"/api/curricula/{entry['id']}", json=fields)
    assert response.status_code == 200, response.text
    return response.json()


def test_a_count_makes_numbered_lessons_without_storing_them(client):
    family, student, subject, _ = household(client)

    entry = curriculum(client, family, subject, lesson_count=3)

    assert entry["lessons_total"] == 3
    assert entry["lessons"] == []
    names = [l["name"] for l in lessons(client, enroll(client, student, entry))]
    assert names == ["Lesson 1", "Lesson 2", "Lesson 3"]


def test_csv_list_is_read_exported_and_read_again(client):
    family, _, subject, _ = household(client)
    parsed = client.post("/api/curricula/parse-lessons", json={"text": CSV}).json()

    entry = curriculum(client, family, subject, lessons=parsed)
    exported = client.get(f"/api/curricula/{entry['id']}/csv").text
    again = client.post("/api/curricula/parse-lessons", json={"text": exported}).json()

    # The export adds each lesson's key and changes nothing else.
    assert all(lesson["key"] for lesson in again)
    assert [{**lesson, "key": None} for lesson in again] == parsed
    assert parsed[0]["name"] == "Counting, to ten"
    assert parsed[0]["estimated_minutes"] == 20
    assert parsed[0]["assignment_templates"] == [
        {"name": "Worksheet 1", "type": "assignment", "points_possible": 10.0},
        {"name": "Quiz", "type": "assignment", "points_possible": None},
    ]


def test_a_pasted_list_is_one_lesson_per_line(client):
    response = client.post(
        "/api/curricula/parse-lessons", json={"text": "Shapes, solid\n\nColors\n"}
    )

    assert [(l["number"], l["name"]) for l in response.json()] == [
        (1, "Shapes, solid"),
        (2, "Colors"),
    ]


def test_a_list_with_a_repeated_number_is_rejected(client):
    response = client.post(
        "/api/curricula/parse-lessons", json={"text": "number,name\n1,One\n1,Again\n"}
    )

    assert response.status_code == 422


def test_editing_the_library_changes_an_enrollment_only_when_applied(client):
    family, student, subject, _ = household(client)
    entry = curriculum(client, family, subject, lesson_count=4)
    enrollment = enroll(client, student, entry)
    set_lesson(client, enrollment, 4, status="completed")
    set_lesson(client, enrollment, 2, notes="Went well")

    updated = _update(client, entry, name="Saxon Math 4", lesson_count=2)

    assert [e["id"] for e in updated["out_of_date_enrollments"]] == [enrollment["id"]]
    assert get_enrollment(client, enrollment)["name"] == "Saxon Math"
    assert len(lessons(client, enrollment)) == 4

    response = client.post(
        f"/api/curricula/{entry['id']}/apply", json={"enrollment_ids": [enrollment["id"]]}
    )

    assert response.status_code == 204
    assert get_enrollment(client, enrollment)["name"] == "Saxon Math 4"
    # The completed lesson stays although the library no longer has it.
    after = {l["number"]: l for l in lessons(client, enrollment)}
    assert sorted(after) == [1, 2, 4]
    assert after[4]["status"] == "completed"
    assert after[2]["notes"] == "Went well"


def test_an_edit_that_leaves_the_structure_alone_prompts_nothing(client):
    family, student, subject, _ = household(client)
    entry = curriculum(client, family, subject, lesson_count=4)
    enroll(client, student, entry)

    assert _update(client, entry, name=entry["name"])["out_of_date_enrollments"] == []


def test_an_entry_in_use_is_archived_and_an_unused_one_removed(client):
    family, student, subject, _ = household(client)
    used = curriculum(client, family, subject, lesson_count=1)
    unused = curriculum(client, family, subject, name="Spare")
    enrollment = enroll(client, student, used)

    assert client.delete(f"/api/curricula/{used['id']}").json() == {"archived": True}
    assert client.delete(f"/api/curricula/{unused['id']}").json() == {"archived": False}

    assert client.get(f"/api/curricula?family_id={family['id']}").json() == []
    assert get_enrollment(client, enrollment)["status"] == "active"
    response = client.post(
        "/api/enrollments", json={"student_id": student["id"], "curriculum_id": used["id"]}
    )
    assert response.status_code == 409
