"""The one grade calculation, used by the API, the reports and the exports so that every
screen shows the same percentage and letter.

A grade is points earned over points possible across done, scored assignments. With
category weights turned on the assignments are grouped by type, each group's ratio of
points is weighted, and the weights are re-normalised over the groups that have scored
work. Which span of work to grade is the caller's choice. Nothing here is stored.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from fractions import Fraction

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Assessment, AssignmentStatus, GradeScale, Settings, Student


@dataclass(frozen=True)
class Grade:
    percentage: float | None = None
    letter: str | None = None


def active_scale(student_id: uuid.UUID, db: Session) -> GradeScale | None:
    """The grade scale that applies to the student's family, if one is active."""
    return db.scalar(
        select(GradeScale)
        .join(Settings, Settings.active_grade_scale_id == GradeScale.id)
        .join(Student, Student.family_id == Settings.family_id)
        .where(Student.id == student_id)
    )


def letter_for(percentage: float, scale: GradeScale | None) -> str | None:
    """The letter of the highest cutoff the percentage reaches."""
    if scale is None:
        return None
    reached = [band for band in scale.bands if float(band.min_percentage) <= percentage]
    if not reached:
        return None
    return max(reached, key=lambda band: (band.min_percentage, band.letter)).letter


def _is_scored(assignment: Assessment) -> bool:
    return (
        assignment.status == AssignmentStatus.done
        and assignment.points_earned is not None
        and bool(assignment.points_possible)
    )


def _points_ratio(assignments: list[Assessment]) -> Fraction:
    earned = sum(Fraction(str(a.points_earned)) for a in assignments)
    possible = sum(Fraction(str(a.points_possible)) for a in assignments)
    return earned / possible


def _percentage(ratio: Fraction) -> float:
    """To one decimal, halves up. The ratio is exact until here, so that a grade lying
    on a half is not rounded down for having been built from thirds or sevenths."""
    exact = ratio * 100
    value = Decimal(exact.numerator) / Decimal(exact.denominator)
    return float(value.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def grade_of(assignments: Iterable[Assessment], scale: GradeScale | None) -> Grade:
    """The grade over the assignments that are done and scored. Without any, or when
    none of them is in a category that carries weight, there is no grade."""
    scored = [a for a in assignments if _is_scored(a)]
    if not scored:
        return Grade()

    if scale is not None and scale.weighted:
        weights = {w.category: Fraction(str(w.weight_percent)) for w in scale.category_weights}
        groups: dict[str, list[Assessment]] = {}
        for assignment in scored:
            if weights.get(assignment.type.value):
                groups.setdefault(assignment.type.value, []).append(assignment)
        if not groups:
            return Grade()
        total = sum(weights[category] for category in groups)
        ratio = sum(weights[c] * _points_ratio(group) for c, group in groups.items()) / total
    else:
        ratio = _points_ratio(scored)

    percentage = _percentage(ratio)
    return Grade(percentage, letter_for(percentage, scale))


def score_of(assignment: Assessment, scale: GradeScale | None) -> Grade:
    """One assignment's own score. Category weights have no bearing on it."""
    if not _is_scored(assignment):
        return Grade()
    percentage = _percentage(_points_ratio([assignment]))
    return Grade(percentage, letter_for(percentage, scale))
