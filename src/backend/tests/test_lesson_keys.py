"""Progress stays with its lesson when lessons take other numbers, in the library or in
a student's copy."""

from __future__ import annotations

import os
import subprocess
import tarfile
import uuid

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.core.backup import _connection_env, write_backup
from app.core.config import settings
from tests.helpers import curriculum, enroll, household, lessons, post, set_lesson

NAMES = ["Alpha", "Bravo", "Charlie"]


def _setup(client, **fields):
    family, student, subject, _ = household(client)
    fields.setdefault("lessons", [{"name": name} for name in NAMES])
    entry = curriculum(client, family, subject, **fields)
    return student, entry, enroll(client, student, entry)


def _order(client, enrollment, numbers):
    response = client.put(
        f"/api/enrollments/{enrollment['id']}/lessons/order", json={"numbers": numbers}
    )
    assert response.status_code == 200, response.text


def _exported(client, entry) -> list[dict]:
    text = client.get(f"/api/curricula/{entry['id']}/csv").text
    return client.post("/api/curricula/parse-lessons", json={"text": text}).json()


def _save(client, entry, rows):
    """Saves an edited lesson list, numbered in the order given."""
    rows = [{**row, "number": number} for number, row in enumerate(rows, start=1)]
    response = client.patch(
        f"/api/curricula/{entry['id']}", json={"lessons": rows, "lesson_count": None}
    )
    assert response.status_code == 200, response.text


def _apply(client, entry, enrollment):
    response = client.post(
        f"/api/curricula/{entry['id']}/apply", json={"enrollment_ids": [enrollment["id"]]}
    )
    assert response.status_code == 204, response.text


def _named(client, enrollment) -> dict[str, dict]:
    return {lesson["name"]: lesson for lesson in lessons(client, enrollment)}


def _done(client, enrollment) -> list[str]:
    return [l["name"] for l in lessons(client, enrollment) if l["status"] == "completed"]


def _work(client, student, enrollment, number):
    """Progress, a note, an assignment and an activity on one lesson."""
    set_lesson(client, enrollment, number, status="completed", completed_date="2026-09-01")
    set_lesson(client, enrollment, number, notes="Took two tries")
    assignment = post(
        client, "/api/assessments", student_id=student["id"], enrollment_id=enrollment["id"],
        lesson_number=number, name="Check", type="quiz",
    )
    activity = post(
        client, "/api/quick-log", student_id=student["id"], enrollment_id=enrollment["id"],
        lesson_number=number, date="2026-09-01",
    )
    return assignment, activity


def _assert_work_is_on(client, enrollment, name, assignment, activity):
    lesson = _named(client, enrollment)[name]
    assert (lesson["status"], lesson["notes"]) == ("completed", "Took two tries")
    for url in (
        f"/api/assessments/{assignment['id']}",
        f"/api/instruction-records/{activity['id']}",
    ):
        assert client.get(url).json()["lesson_number"] == lesson["number"]


def test_applying_after_a_reorder_keeps_work_on_its_lesson(client):
    student, entry, enrollment = _setup(client)
    assignment, activity = _work(client, student, enrollment, 1)
    _order(client, enrollment, [2, 3, 1])
    rows = _exported(client, entry)
    rows[0]["name"] = "Alpha, revised"
    _save(client, entry, rows)

    _apply(client, entry, enrollment)

    assert [l["name"] for l in lessons(client, enrollment)] == [
        "Alpha, revised", "Bravo", "Charlie",
    ]
    assert _done(client, enrollment) == ["Alpha, revised"]
    _assert_work_is_on(client, enrollment, "Alpha, revised", assignment, activity)


@pytest.mark.parametrize("keyed", [True, False])
def test_a_lesson_inserted_in_the_library_takes_no_progress(client, keyed):
    student, entry, enrollment = _setup(client)
    assignment, activity = _work(client, student, enrollment, 1)
    rows = _exported(client, entry)
    if not keyed:
        rows = [{"name": row["name"]} for row in rows]
    _save(client, entry, [{"name": "Zero"}, *rows])

    _apply(client, entry, enrollment)

    assert [l["name"] for l in lessons(client, enrollment)] == ["Zero", *NAMES]
    assert _done(client, enrollment) == ["Alpha"]
    _assert_work_is_on(client, enrollment, "Alpha", assignment, activity)


def test_a_lesson_deleted_from_the_library_keeps_its_work_in_the_copy(client):
    student, entry, enrollment = _setup(client)
    assignment, activity = _work(client, student, enrollment, 1)
    set_lesson(client, enrollment, 3, status="completed", completed_date="2026-09-02")
    _save(client, entry, _exported(client, entry)[1:])

    _apply(client, entry, enrollment)

    assert [l["name"] for l in lessons(client, enrollment)] == ["Bravo", "Charlie", "Alpha"]
    assert _done(client, enrollment) == ["Charlie", "Alpha"]
    _assert_work_is_on(client, enrollment, "Alpha", assignment, activity)


def test_a_new_lesson_in_place_of_a_deleted_one_takes_no_progress(client):
    _, entry, enrollment = _setup(client)
    set_lesson(client, enrollment, 2, status="completed", completed_date="2026-09-01")
    rows = _exported(client, entry)
    _save(client, entry, [rows[0], {"name": "Delta"}, rows[2]])

    _apply(client, entry, enrollment)

    assert _done(client, enrollment) == ["Bravo"]
    assert _named(client, enrollment)["Delta"]["status"] == "not_started"


def test_a_list_without_keys_that_moves_and_renames_gives_no_progress_away(client):
    _, entry, enrollment = _setup(client)
    set_lesson(client, enrollment, 1, status="completed", completed_date="2026-09-01")
    _save(client, entry, [{"name": "Zero"}, {"name": "Alpha again"}, {"name": "Bravo"}])

    _apply(client, entry, enrollment)

    assert _done(client, enrollment) == ["Alpha"]


def test_a_lesson_renamed_in_place_keeps_its_progress(client):
    _, entry, enrollment = _setup(client)
    set_lesson(client, enrollment, 2, status="completed", completed_date="2026-09-01")
    _save(client, entry, [{"name": "Alpha"}, {"name": "Bee"}, {"name": "Charlie"}])

    _apply(client, entry, enrollment)

    assert _done(client, enrollment) == ["Bee"]


def test_counted_lessons_keep_their_progress_through_a_reorder_and_a_list(client):
    _, entry, enrollment = _setup(client, lessons=None, lesson_count=3)
    set_lesson(client, enrollment, 1, status="completed", completed_date="2026-09-01")
    _order(client, enrollment, [2, 3, 1])

    _apply(client, entry, enrollment)

    assert _done(client, enrollment) == ["Lesson 1"]

    _order(client, enrollment, [3, 2, 1])
    _save(client, entry, [{"name": name} for name in NAMES])
    _apply(client, entry, enrollment)

    assert _done(client, enrollment) == ["Alpha"]


def test_a_held_deletion_removes_the_lesson_meant_after_a_reorder(client):
    _, _, enrollment = _setup(client)
    bravo = _named(client, enrollment)["Bravo"]
    _order(client, enrollment, [2, 1, 3])

    response = client.delete(
        f"/api/enrollments/{enrollment['id']}/lessons/{bravo['number']}?key={bravo['key']}"
    )

    assert response.status_code == 204
    assert [l["name"] for l in lessons(client, enrollment)] == ["Alpha", "Charlie"]


def test_keys_are_exported_and_an_imported_list_makes_new_lessons(client):
    family, student, subject, _ = household(client)
    entry = curriculum(client, family, subject, lessons=[{"name": name} for name in NAMES])
    enrollment = enroll(client, student, entry)
    _order(client, enrollment, [3, 1, 2])

    data = client.get(f"/api/export/json?family_id={family['id']}").json()
    library = {row["name"]: row["key"] for row in data["curriculum_lessons"]}
    assert library == {row["name"]: row["key"] for row in data["enrollment_lessons"]}

    copy = curriculum(client, family, subject, name="Copy", lessons=_exported(client, entry))
    assert not {row["key"] for row in copy["lessons"]} & set(library.values())


def test_a_key_used_twice_is_refused(client):
    _, entry, _ = _setup(client)
    rows = _exported(client, entry)
    rows[1]["key"] = rows[0]["key"]

    response = client.patch(f"/api/curricula/{entry['id']}", json={"lessons": rows})

    assert response.status_code == 422


def test_a_backup_restores_keys_and_order(client, backups, tmp_path):
    _, _, enrollment = _setup(client)
    _order(client, enrollment, [3, 1, 2])
    archive = write_backup("lesson-keys")
    with tarfile.open(archive) as tar:
        tar.extractall(tmp_path / "restored", filter="data")
    query = text(
        "SELECT number, name, key::text FROM enrollment_lessons ORDER BY enrollment_id, number"
    )

    database = f"kayledex_restore_{uuid.uuid4().hex[:8]}"
    admin = create_engine(settings.database_url, isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{database}"'))
    restored = create_engine(make_url(settings.database_url).set(database=database))
    try:
        subprocess.run(
            ["psql", "-v", "ON_ERROR_STOP=1", "-q", "-f", tmp_path / "restored" / "database.sql"],
            env={**os.environ, **_connection_env(), "PGDATABASE": database},
            check=True,
            capture_output=True,
        )
        with restored.connect() as conn:
            after = conn.execute(query).all()
        with admin.connect() as original:
            assert after == original.execute(query).all()
        assert [row.name for row in after] == ["Charlie", "Alpha", "Bravo"]
    finally:
        restored.dispose()
        with admin.connect() as conn:
            conn.execute(text(f'DROP DATABASE "{database}" WITH (FORCE)'))
        admin.dispose()
