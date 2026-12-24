from datetime import date

from app.core.grading import active_scale, score_of
from app.curriculum.enrollments import new_enrollment
from app.models import (
    Assessment,
    AssessmentType,
    Curriculum,
    Family,
    GradeScale,
    GradeScaleBand,
    Settings,
    Student,
    Subject,
)


def _make_assessment(db, *, points_earned, points_possible, with_scale):
    family = Family(name="The Test Family")
    db.add(family)
    db.flush()

    student = Student(family_id=family.id, name="Kaylee")
    subject = Subject(family_id=family.id, name="Mathematics")
    db.add_all([student, subject])
    db.flush()

    if with_scale:
        scale = GradeScale(family_id=family.id, name="Standard")
        db.add(scale)
        db.flush()
        db.add(GradeScaleBand(grade_scale_id=scale.id, letter="A", min_percentage=90))
        db.add(GradeScaleBand(grade_scale_id=scale.id, letter="B", min_percentage=80))
        db.add(Settings(family_id=family.id, active_grade_scale_id=scale.id))
    else:
        db.add(Settings(family_id=family.id))

    entry = Curriculum(family_id=family.id, subject_id=subject.id, name="Saxon Math")
    db.add(entry)
    db.flush()
    enrollment = new_enrollment(student.id, entry)
    db.add(enrollment)
    db.flush()

    assessment = Assessment(
        student_id=student.id,
        enrollment_id=enrollment.id,
        subject_id=subject.id,
        name="Chapter 4 Test",
        date=date(2026, 9, 1),
        type=AssessmentType.test,
        points_earned=points_earned,
        points_possible=points_possible,
    )
    db.add(assessment)
    db.commit()
    return assessment


def test_score_with_matching_band(db):
    assessment = _make_assessment(db, points_earned=93, points_possible=100, with_scale=True)

    score = score_of(assessment, active_scale(assessment.student_id, db))

    assert score.percentage == 93.0
    assert score.letter == "A"


def test_score_without_active_scale_returns_percentage_only(db):
    assessment = _make_assessment(db, points_earned=45, points_possible=50, with_scale=False)

    score = score_of(assessment, active_scale(assessment.student_id, db))

    assert score.percentage == 90.0
    assert score.letter is None


def test_score_without_points_returns_none(db):
    assessment = _make_assessment(db, points_earned=None, points_possible=None, with_scale=True)

    score = score_of(assessment, active_scale(assessment.student_id, db))

    assert score.percentage is None
    assert score.letter is None
