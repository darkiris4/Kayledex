"""One grade calculation, seen through the API and the reports."""

import csv
import io
from datetime import date

from tests.helpers import curriculum, enroll, get_enrollment, household, post

TODAY = date.today().isoformat()


def _setup(client, **scale):
    family, student, subject, school_year = household(client)
    enrollment = enroll(client, student, curriculum(client, family, subject))
    scale_id = client.get(f"/api/grade-scales?family_id={family['id']}").json()[0]["id"]
    if scale:
        response = client.patch(f"/api/grade-scales/{scale_id}", json=scale)
        assert response.status_code == 200, response.text
    return student, enrollment, school_year


def _score(client, student, enrollment, earned, possible, kind="assignment", on="2026-09-01"):
    return post(
        client,
        "/api/assessments",
        student_id=student["id"],
        enrollment_id=enrollment["id"],
        name=f"{earned}/{possible}",
        type=kind,
        date=on,
        points_earned=earned,
        points_possible=possible,
    )


def _report(client, school_year, slug):
    url = f"/api/reports/{slug}?school_year_id={school_year['id']}&format=csv"
    return list(csv.DictReader(io.StringIO(client.get(url).text)))


def _grade(client, enrollment):
    read = get_enrollment(client, enrollment)
    return read["grade_percentage"], read["grade_letter"]


def _weights(**categories):
    return [{"category": k, "weight_percent": v} for k, v in categories.items()]


def test_points_earned_over_points_possible(client):
    student, enrollment, school_year = _setup(client)
    assert _grade(client, enrollment) == (None, None)

    _score(client, student, enrollment, 100, 100)
    _score(client, student, enrollment, 0, 10)

    assert _grade(client, enrollment) == (90.9, "A")
    card = _report(client, school_year, "report-card")[0]
    assert (card["percentage"], card["letter_grade"], card["assignment_count"]) == (
        "90.9",
        "A",
        "2",
    )


def test_the_letter_follows_the_rounded_percentage(client):
    student, enrollment, _ = _setup(client)

    assignment = _score(client, student, enrollment, 179.91, 200)  # 89.955

    assert (assignment["percentage"], assignment["letter_grade"]) == (90.0, "A")
    assert _grade(client, enrollment) == (90.0, "A")


def test_category_weights_are_shared_among_categories_with_scored_work(client):
    student, enrollment, school_year = _setup(
        client,
        weighted=True,
        category_weights=_weights(test=60, assignment=30, quiz=10),
    )
    _score(client, student, enrollment, 30, 50, "test")
    _score(client, student, enrollment, 10, 10)
    _score(client, student, enrollment, 10, 10)

    # (60 x 0.6 + 30 x 1.0) / 90, with nothing yet in quizzes.
    assert _grade(client, enrollment) == (73.3, "C")
    assert _report(client, school_year, "report-card")[0]["percentage"] == "73.3"


def test_a_weighted_grade_on_a_half_rounds_up(client):
    student, enrollment, _ = _setup(
        client, weighted=True, category_weights=_weights(test=50, assignment=25, quiz=25)
    )
    _score(client, student, enrollment, 5, 6, "test")
    _score(client, student, enrollment, 7, 12, "assignment")
    _score(client, student, enrollment, 12, 15, "quiz")

    # Exactly 76.25, from ratios that do not terminate.
    assert _grade(client, enrollment) == (76.3, "C")


def test_work_in_an_unweighted_category_alone_has_no_grade(client):
    student, enrollment, _ = _setup(client, weighted=True, category_weights=_weights(test=100))

    _score(client, student, enrollment, 5, 5, "oral")

    assert _grade(client, enrollment) == (None, None)


def test_a_year_grades_the_work_dated_in_it(client):
    student, enrollment, school_year = _setup(client)
    post(
        client,
        "/api/school-years",
        student_id=student["id"],
        name="Next",
        start_date="2027-08-01",
        end_date="2028-05-31",
    )
    _score(client, student, enrollment, 10, 10)
    _score(client, student, enrollment, 0, 10, on="2027-09-01")

    assert _grade(client, enrollment) == (50.0, "F")
    assert _report(client, school_year, "report-card")[0]["percentage"] == "100.0"


def test_scores_and_subject_activity_in_the_other_reports(client):
    student, enrollment, school_year = _setup(client)
    _score(client, student, enrollment, 45, 50, on=TODAY)
    post(
        client,
        "/api/quick-log",
        student_id=student["id"],
        subject_id=enrollment["subject_id"],
        date=TODAY,
        duration_minutes=20,
    )

    log = _report(client, school_year, "daily-activity-log")
    assert [row["score"] for row in log if row["record_type"] == "Assignment"] == ["90.0% (A)"]
    activity = _report(client, school_year, "subject-activity")[0]
    assert activity["assignment_count"] == "1"
    assert "average_percentage" not in activity


def test_cutoffs_are_unique_and_start_at_zero(client):
    family = post(client, "/api/families", name="F")

    def create(*cutoffs, **fields):
        bands = [{"letter": f"L{i}", "min_percentage": c} for i, c in enumerate(cutoffs)]
        return client.post(
            "/api/grade-scales",
            json={"family_id": family["id"], "name": "S", "bands": bands, **fields},
        )

    for cutoffs in ((), (50, 90), (0, 90, 90)):
        assert create(*cutoffs).status_code == 422
    assert create(0, 90).status_code == 201


def test_weighting_needs_weights_adding_to_100(client):
    family = post(client, "/api/families", name="F")
    scale = client.get(f"/api/grade-scales?family_id={family['id']}").json()[0]
    url = f"/api/grade-scales/{scale['id']}"
    assert scale["weighted"] is False

    for body in (
        {"weighted": True},
        {"weighted": True, "category_weights": _weights(test=60, quiz=30)},
        {"category_weights": _weights(test=50) + _weights(test=50)},
        {"category_weights": _weights(homework=100)},
    ):
        assert client.patch(url, json=body).status_code == 422, body

    weights = _weights(test=60, quiz=40)
    assert client.patch(url, json={"weighted": True, "category_weights": weights}).status_code == 200
    assert client.patch(url, json={"category_weights": _weights(test=1)}).status_code == 422
    assert client.patch(url, json={"name": "Renamed"}).status_code == 200
