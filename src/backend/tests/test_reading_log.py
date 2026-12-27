import pytest

from tests.helpers import household, post


def _books(client, student):
    return client.get(f"/api/reading-log?student_id={student['id']}").json()


def test_books_are_added_changed_and_removed(client):
    _, student, *_ = household(client)
    old = post(
        client, "/api/reading-log", student_id=student["id"], title="Old", finished_date="2026-09-01"
    )
    post(client, "/api/reading-log", student_id=student["id"], title="Now", author="  ")

    assert [b["title"] for b in _books(client, student)] == ["Now", "Old"]
    assert _books(client, student)[0]["author"] is None

    response = client.put(
        f"/api/reading-log/{old['id']}", json={"title": "Older", "notes": "Loved it"}
    )
    assert response.status_code == 200 and response.json()["finished_date"] is None

    assert client.delete(f"/api/reading-log/{old['id']}").status_code == 204
    assert [b["title"] for b in _books(client, student)] == ["Now"]


@pytest.mark.parametrize(
    "fields",
    [{"title": " "}, {"title": "x" * 301}, {"title": "A", "started_date": "2026-09-02", "finished_date": "2026-09-01"}],
)
def test_a_book_has_a_title_and_dates_in_order(client, fields):
    _, student, *_ = household(client)

    response = client.post("/api/reading-log", json={"student_id": student["id"], **fields})

    assert response.status_code == 422


def test_deleting_the_student_removes_their_books(client, db):
    from app.models import ReadingLogEntry

    _, student, *_ = household(client)
    post(client, "/api/reading-log", student_id=student["id"], title="A")

    assert client.delete(f"/api/students/{student['id']}").status_code == 204
    assert db.query(ReadingLogEntry).count() == 0


def test_books_are_exported_as_csv_and_found_by_search(client):
    family, student, *_ = household(client)
    post(
        client,
        "/api/reading-log",
        student_id=student["id"],
        title="Charlotte's Web",
        author="E. B. White",
        finished_date="2026-09-05",
    )

    text = client.get(f"/api/export/csv/reading_log_entries?family_id={family['id']}").text
    assert "Charlotte's Web" in text
    url = f"/api/search?family_id={family['id']}&q=white&start=2026-09-01&end=2026-09-30"
    (group,) = client.get(url).json()["groups"]
    assert group["kind"] == "books" and group["results"][0]["date"] == "2026-09-05"
