from __future__ import annotations

import enum
import uuid
from datetime import date

from sqlalchemy import CheckConstraint, Date, Enum, ForeignKey, Index, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPKMixin


class AssessmentType(str, enum.Enum):
    assignment = "assignment"
    quiz = "quiz"
    test = "test"
    project = "project"
    oral = "oral"
    other = "other"


class AssignmentStatus(str, enum.Enum):
    todo = "todo"
    done = "done"


class Assessment(Base, UUIDPKMixin, TimestampMixin):
    """An assignment of an enrollment: work to do, or work done and possibly scored.

    Points/percentage are stored; the letter grade is derived at read time from the
    active GradeScale, never stored — the same facts-vs-configuration split as
    compliance (spec section 48): change the scale and every past assessment's
    displayed grade updates with it, no backfill needed.
    """

    __tablename__ = "assessments"
    __table_args__ = (
        Index("ix_assessments_student_id_date", "student_id", "date"),
        CheckConstraint(
            "(status = 'done') = (date IS NOT NULL)", name="ck_assessments_date_when_done"
        ),
    )

    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("students.id"))
    subject_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("subjects.id"), index=True)
    enrollment_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("enrollments.id"), index=True)
    lesson_number: Mapped[int | None] = mapped_column(Integer, default=None)

    name: Mapped[str] = mapped_column(String(200))
    status: Mapped[AssignmentStatus] = mapped_column(
        Enum(AssignmentStatus, name="assignment_status"), default=AssignmentStatus.done
    )
    # The day the work was done, so empty while it is still to do.
    date: Mapped[date | None] = mapped_column(Date, default=None)
    type: Mapped[AssessmentType] = mapped_column(Enum(AssessmentType, name="assessment_type"))
    points_earned: Mapped[float | None] = mapped_column(Numeric(8, 2), default=None)
    points_possible: Mapped[float | None] = mapped_column(Numeric(8, 2), default=None)
    weight: Mapped[float | None] = mapped_column(Numeric(5, 2), default=None)
    notes: Mapped[str | None] = mapped_column(String(2000), default=None)

    student: Mapped["Student"] = relationship()
    subject: Mapped["Subject"] = relationship()
    enrollment: Mapped["Enrollment"] = relationship()
