from __future__ import annotations

import uuid
from datetime import date as date_type

from sqlalchemy import Date, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPKMixin


class CourseRecord(Base, UUIDPKMixin, TimestampMixin):
    """The family's statement that a finished curriculum fulfilled a course. It carries
    no credit, and its hours and grade are derived from the enrollment."""

    __tablename__ = "course_records"
    __table_args__ = (UniqueConstraint("enrollment_id", name="uq_course_record_enrollment"),)

    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("students.id"), index=True)
    enrollment_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("enrollments.id"))
    subject_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("subjects.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    grade_level: Mapped[str | None] = mapped_column(String(50), default=None)
    completion_date: Mapped[date_type] = mapped_column(Date)

    enrollment: Mapped["Enrollment"] = relationship()


class SubjectNote(Base, UUIDPKMixin, TimestampMixin):
    """A plain note about a student in a subject. It records no proficiency."""

    __tablename__ = "subject_notes"

    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("students.id"), index=True)
    subject_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("subjects.id"), index=True)
    enrollment_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("enrollments.id", ondelete="SET NULL"), default=None
    )
    date: Mapped[date_type] = mapped_column(Date)
    text: Mapped[str] = mapped_column(String(2000))
