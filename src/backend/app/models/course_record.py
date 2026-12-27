from __future__ import annotations

import uuid
from datetime import date as date_type
from datetime import datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, ForeignKey, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPKMixin


class CourseRecord(Base, UUIDPKMixin, TimestampMixin):
    """The family's statement that a finished curriculum fulfilled a course. Its hours
    and grade are derived from the enrollment. Finalising it adds an official version,
    which holds them frozen together with any credit."""

    __tablename__ = "course_records"
    __table_args__ = (UniqueConstraint("enrollment_id", name="uq_course_record_enrollment"),)

    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("students.id"), index=True)
    enrollment_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("enrollments.id"))
    subject_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("subjects.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    grade_level: Mapped[str | None] = mapped_column(String(50), default=None)
    completion_date: Mapped[date_type] = mapped_column(Date)
    # The heading it is listed under on a transcript, where the family chose one.
    transcript_year: Mapped[str | None] = mapped_column(String(100), default=None)

    enrollment: Mapped["Enrollment"] = relationship()
    versions: Mapped[list["CourseRecordVersion"]] = relationship(
        cascade="all, delete-orphan", order_by="CourseRecordVersion.number"
    )

    @property
    def official(self) -> "CourseRecordVersion | None":
        """The version in force: the one finalised last."""
        return self.versions[-1] if self.versions else None


class CourseRecordVersion(Base, UUIDPKMixin, TimestampMixin):
    """What a course record stated each time it was finalised. A version is never
    changed afterwards."""

    __tablename__ = "course_record_versions"
    __table_args__ = (
        UniqueConstraint("course_record_id", "number", name="uq_course_record_version"),
    )

    course_record_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("course_records.id", ondelete="CASCADE")
    )
    number: Mapped[int]
    finalised_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    title: Mapped[str] = mapped_column(String(200))
    curriculum_name: Mapped[str] = mapped_column(String(200))
    subject_name: Mapped[str] = mapped_column(String(100))
    grade_level: Mapped[str | None] = mapped_column(String(50), default=None)
    description: Mapped[str | None] = mapped_column(String(2000), default=None)
    completion_date: Mapped[date_type] = mapped_column(Date)
    # The grade of the scored work, or what was typed where there is none.
    grade_percentage: Mapped[float | None] = mapped_column(Numeric(5, 2), default=None)
    grade_letter: Mapped[str | None] = mapped_column(String(5), default=None)
    grade_text: Mapped[str | None] = mapped_column(String(20), default=None)
    minutes_logged: Mapped[int]
    credit: Mapped[float | None] = mapped_column(Numeric(4, 2), default=None)
    credit_earned: Mapped[float | None] = mapped_column(Numeric(4, 2), default=None)
    # The grade scale in force, as [{letter, min_percentage}], and its passing cutoff.
    bands: Mapped[list | None] = mapped_column(JSON, default=None)
    passing_percentage: Mapped[float] = mapped_column(Numeric(5, 2))
    level: Mapped[str | None] = mapped_column(String(10), default=None)  # honors or ap
    # Counts work below ninth grade on the transcript.
    high_school_credit: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )
    # Identifies the work the version was made from, for telling whether it has changed.
    fingerprint: Mapped[str] = mapped_column(String(64))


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
