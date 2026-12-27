"""The transcript of a student: the official course records, grouped by the year each is
listed under, with the credit earned and the grade point average.

The average is on a 4.0 scale, from the letter grade of each record with a credit,
weighted by that credit. A weighted average, which adds to honors and AP courses, is
given as well where a counted course has either. Courses below ninth grade are left off
unless marked as high school work.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.grading import active_scale
from app.curriculum.completion import GRADE_ORDER
from app.curriculum.official import year_of_record
from app.models import CourseRecord, CourseRecordVersion

BELOW_HIGH_SCHOOL = GRADE_ORDER[: GRADE_ORDER.index("9th")]
LEVEL_LABELS = {"honors": "Honors", "ap": "AP"}
LEVEL_BOOSTS = {"honors": Decimal("0.5"), "ap": Decimal("1.0")}
_LETTER_POINTS = {"A": Decimal(4), "B": Decimal(3), "C": Decimal(2), "D": Decimal(1)}
_MODIFIERS = {"+": Decimal("0.3"), "": Decimal(0), "-": Decimal("-0.3")}
_LETTER = re.compile(r"([A-D])([+-]?)")


def grade_points(letter: str | None) -> Decimal | None:
    """The points of a letter from A to F. Any other grade has none, and does not count
    toward the average."""
    text = (letter or "").strip().upper()
    if text == "F":
        return Decimal(0)
    match = _LETTER.fullmatch(text)
    if not match:
        return None
    points = _LETTER_POINTS[match.group(1)] + _MODIFIERS[match.group(2)]
    return min(points, Decimal(4))


def before_high_school(grade_level: str | None) -> bool:
    """A record without a grade level is taken to be high school work."""
    return grade_level in BELOW_HIGH_SCHOOL


def on_transcript(version: CourseRecordVersion) -> bool:
    return version.high_school_credit or not before_high_school(version.grade_level)


def default_year(record: CourseRecord, db: Session) -> str:
    """The school year the course was completed in, or the calendar year where the
    student had none by then."""
    day = record.official.completion_date if record.official else record.completion_date
    year = year_of_record(day, record.student_id, db)
    return year.name if year else str(day.year)


def official_records(student_id: uuid.UUID, db: Session) -> list[CourseRecord]:
    """The records on the transcript, in the order of completion."""
    records = db.scalars(
        select(CourseRecord).where(CourseRecord.student_id == student_id)
    ).all()
    return sorted(
        (r for r in records if r.official and on_transcript(r.official)),
        key=lambda r: (r.official.completion_date, r.official.title),
    )


@dataclass(frozen=True)
class Average:
    unweighted: float | None
    weighted: float | None  # only where a counted course has a boost


def average(versions: list[CourseRecordVersion]) -> Average:
    credits = plain = boosted = Decimal(0)
    any_boost = False
    for version in versions:
        points = grade_points(version.grade_letter)
        if points is None or not version.credit:
            continue
        credit = Decimal(str(version.credit))
        boost = LEVEL_BOOSTS.get(version.level, Decimal(0))
        any_boost = any_boost or bool(boost)
        credits += credit
        plain += credit * points
        # A course whose credit was not earned gains nothing from its level.
        boosted += credit * (points + boost if version.credit_earned else points)
    if not credits:
        return Average(None, None)

    def rounded(total: Decimal) -> float:
        return float((total / credits).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))

    return Average(rounded(plain), rounded(boosted) if any_boost else None)


def _credit(value) -> float | None:
    return None if value is None else float(value)


def _row(version: CourseRecordVersion, year: str) -> dict:
    percentage = version.grade_percentage
    return {
        "year": year,
        "course_name": version.title,
        "subject_name": version.subject_name,
        "level": LEVEL_LABELS.get(version.level, ""),
        "grade": version.grade_letter or version.grade_text,
        "percentage": None if percentage is None else float(percentage),
        "credit": _credit(version.credit),
        "credit_earned": _credit(version.credit_earned),
    }


def transcript(student_id: uuid.UUID, db: Session) -> dict:
    records = official_records(student_id, db)
    years: dict[str, list[dict]] = {}
    for record in records:
        year = record.transcript_year or default_year(record, db)
        years.setdefault(year, []).append(_row(record.official, year))
    versions = [record.official for record in records]
    scale = active_scale(student_id, db)
    bands = sorted(scale.bands, key=lambda b: -b.min_percentage) if scale else []
    return {
        "years": [
            {
                "name": name,
                "courses": rows,
                "credits": round(sum(row["credit_earned"] or 0 for row in rows), 2),
            }
            for name, rows in years.items()
        ],
        "total_credits": round(sum(float(v.credit_earned or 0) for v in versions), 2),
        "average": average(versions),
        "key": [
            {
                "letter": band.letter,
                "from_percentage": float(band.min_percentage),
                "points": None
                if grade_points(band.letter) is None
                else float(grade_points(band.letter)),
            }
            for band in bands
        ],
        "descriptions": [
            {"course_name": v.title, "description": v.description}
            for v in versions
            if v.description
        ],
    }


def transcript_rows(data: dict) -> list[dict]:
    return [row for year in data["years"] for row in year["courses"]]
