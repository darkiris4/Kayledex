import pytest

from tests.helpers import curriculum, enroll, household, post


@pytest.fixture
def records(client):
    family, student, subject, school_year = household(client)
    sibling = post(client, "/api/students", family_id=family["id"], name="Robin")
    post(
        client,
        "/api/school-years",
        student_id=sibling["id"],
        name="Year",
        start_date="2026-08-01",
        end_date="2027-05-31",
    )
    entry = curriculum(client, family, subject, lessons=[{"name": "Adding fractions"}])
    enrollment = enroll(client, student, entry)
    curriculum(client, family, subject, name="Fraction games")
    post(
        client,
        "/api/quick-log",
        student_id=student["id"],
        subject_id=subject["id"],
        date="2026-09-02",
        activity_description="Cut a pizza into fractions",
    )
    post(
        client,
        "/api/quick-log",
        student_id=sibling["id"],
        subject_id=subject["id"],
        date="2026-10-05",
        activity_description="Baking",
        notes="Measured a fraction of a cup",
    )
    post(
        client,
        "/api/assessments",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        name="Fractions quiz",
    )
    post(client, "/api/subject-notes", enrollment_id=enrollment["id"], text="Fractions clicked.")
    return family, student, sibling, enrollment


def _find(client, family, q, **params):
    response = client.get("/api/search", params={"family_id": family["id"], "q": q, **params})
    assert response.status_code == 200, response.text
    return {group["kind"]: group["results"] for group in response.json()["groups"]}


def test_every_kind_of_record_is_found_by_a_word_or_its_beginning(client, records):
    family, student, _, enrollment = records

    for word in ["fractions", "Fraction", "frac"]:
        found = _find(client, family, word)
        assert set(found) == {"activities", "assignments", "notes", "lessons", "library"}
    assert [hit["date"] for hit in found["activities"]] == ["2026-10-05", "2026-09-02"]
    assert found["lessons"][0]["enrollment_id"] == enrollment["id"]
    assert found["lessons"][0]["student_id"] == student["id"]
    assert found["library"][0]["title"] == "Fraction games"
    assert [hit["title"] for hit in _find(client, family, "saxon")["curricula"]] == ["Saxon Math"]


def test_every_word_has_to_match(client, records):
    family, *_ = records

    found = _find(client, family, "pizza fractions")

    assert list(found) == ["activities"] and len(found["activities"]) == 1


def test_results_are_filtered_by_student_and_dates(client, records):
    family, _, sibling, _ = records

    assert list(_find(client, family, "fraction", student_id=sibling["id"])) == ["activities"]
    found = _find(client, family, "fraction", start="2026-09-01", end="2026-09-30")
    assert list(found) == ["activities"] and found["activities"][0]["date"] == "2026-09-02"


def test_a_completed_lesson_is_dated(client, records):
    family, _, _, enrollment = records
    client.patch(
        f"/api/enrollments/{enrollment['id']}/lessons/1",
        json={"status": "completed", "completed_date": "2026-09-09"},
    )

    found = _find(client, family, "adding", start="2026-09-09", end="2026-09-09")

    assert found["lessons"][0]["date"] == "2026-09-09"


@pytest.mark.parametrize("q", ["", "   ", "the", "&|!():*'\"\\", "zebra"])
def test_odd_input_finds_nothing_and_does_not_fail(client, records, q):
    family, *_ = records

    assert _find(client, family, q) == {}


def test_another_family_is_not_searched(client, records):
    other = post(client, "/api/families", name="Other")

    assert _find(client, other, "fraction") == {}


def test_long_lists_are_cut_short(client, records):
    family, student, *_ = records
    subject = client.get(f"/api/subjects?family_id={family['id']}").json()[0]
    for day in range(1, 29):
        for _ in range(2):
            post(
                client,
                "/api/quick-log",
                student_id=student["id"],
                subject_id=subject["id"],
                date=f"2026-11-{day:02d}",
                activity_description="Fraction drill",
            )

    response = client.get("/api/search", params={"family_id": family["id"], "q": "drill"}).json()

    assert response["groups"][0]["more"] is True and len(response["groups"][0]["results"]) == 50


def test_a_record_naming_another_familys_subject_does_not_break_search(client):
    family, student, *_ = household(client)
    other = post(client, "/api/families", name="Other")
    elsewhere = post(client, "/api/subjects", family_id=other["id"], name="Elsewhere")
    post(
        client,
        "/api/quick-log",
        student_id=student["id"],
        subject_id=elsewhere["id"],
        date="2026-09-02",
        activity_description="Volcano model",
    )

    response = client.get(f"/api/search?family_id={family['id']}&q=volcano")

    assert response.status_code == 200
    assert response.json()["groups"][0]["results"][0]["subject"] is None
