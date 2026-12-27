from __future__ import annotations

import enum
import uuid
from datetime import date, datetime

from sqlalchemy import JSON, Date, DateTime, Enum, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPKMixin
from app.models.curriculum import LessonMixin, StructureMixin


class EnrollmentStatus(str, enum.Enum):
    planned = "planned"
    active = "active"
    paused = "paused"
    completed = "completed"
    set_aside = "set_aside"


class LessonStatus(str, enum.Enum):
    """A lesson that has not been started has no progress row, so not_started is never
    stored."""

    not_started = "not_started"
    in_progress = "in_progress"
    completed = "completed"
    mastered = "mastered"
    skipped = "skipped"
    excused = "excused"


class Enrollment(Base, UUIDPKMixin, TimestampMixin, StructureMixin):
    """A student working through a curriculum, holding its own copy of the structure so
    that editing the library never changes it. It belongs to no school year."""

    __tablename__ = "enrollments"

    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("students.id"), index=True)
    curriculum_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("curricula.id"), index=True)
    subject_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("subjects.id"), index=True)
    copied_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[EnrollmentStatus] = mapped_column(
        Enum(EnrollmentStatus, name="enrollment_status"), default=EnrollmentStatus.active
    )
    started_date: Mapped[date | None] = mapped_column(Date, default=None)
    completed_date: Mapped[date | None] = mapped_column(Date, default=None)
    # The end date a curriculum was planned with, where one was recorded.
    planned_end_date: Mapped[date | None] = mapped_column(Date, default=None)
    end_reason: Mapped[str | None] = mapped_column(String(500), default=None)
    # A date the family would like to finish by. It schedules nothing.
    target_date: Mapped[date | None] = mapped_column(Date, default=None)
    predecessor_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("enrollments.id", ondelete="SET NULL"), default=None
    )
    # The name the work is reported under, when it differs from the curriculum's name.
    course_title: Mapped[str | None] = mapped_column(String(200), default=None)

    # The evidence a completion was confirmed on, as it stood at that moment.
    completion_summary: Mapped[dict | None] = mapped_column(JSON, default=None)
    # The state of the lessons at which the completion review was last dismissed.
    review_dismissed: Mapped[str | None] = mapped_column(String(64), default=None)

    curriculum: Mapped["Curriculum"] = relationship()
    subject: Mapped["Subject"] = relationship()
    lessons: Mapped[list["EnrollmentLesson"]] = relationship(
        cascade="all, delete-orphan", order_by="EnrollmentLesson.number"
    )
    progress: Mapped[list["LessonProgress"]] = relationship(
        cascade="all, delete-orphan", order_by="LessonProgress.number"
    )
    status_history: Mapped[list["EnrollmentStatusEvent"]] = relationship(
        cascade="all, delete-orphan",
        order_by="(EnrollmentStatusEvent.date, EnrollmentStatusEvent.created_at)",
    )


class EnrollmentLesson(Base, UUIDPKMixin, TimestampMixin, LessonMixin):
    __tablename__ = "enrollment_lessons"
    __table_args__ = (
        UniqueConstraint("enrollment_id", "number", name="uq_enrollment_lesson_number"),
        UniqueConstraint("enrollment_id", "key", name="uq_enrollment_lesson_key"),
    )

    enrollment_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("enrollments.id"))
    notes: Mapped[str | None] = mapped_column(String(2000), default=None)


class LessonProgress(Base, UUIDPKMixin, TimestampMixin):
    __tablename__ = "lesson_progress"
    __table_args__ = (
        UniqueConstraint("enrollment_id", "number", name="uq_lesson_progress_number"),
    )

    enrollment_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("enrollments.id"))
    number: Mapped[int]
    status: Mapped[LessonStatus] = mapped_column(Enum(LessonStatus, name="lesson_status"))
    completed_date: Mapped[date | None] = mapped_column(Date, default=None)
    reason: Mapped[str | None] = mapped_column(String(500), default=None)


class EnrollmentStatusEvent(Base, UUIDPKMixin, TimestampMixin):
    __tablename__ = "enrollment_status_events"

    enrollment_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("enrollments.id"), index=True)
    status: Mapped[EnrollmentStatus] = mapped_column(
        Enum(EnrollmentStatus, name="enrollment_status")
    )
    date: Mapped[date] = mapped_column(Date)
    reason: Mapped[str | None] = mapped_column(String(500), default=None)
