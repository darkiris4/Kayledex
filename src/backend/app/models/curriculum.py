from __future__ import annotations

import enum
import uuid

from sqlalchemy import JSON, Boolean, Enum, ForeignKey, Integer, Numeric, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPKMixin


class TrackingMethod(str, enum.Enum):
    lessons = "lessons"
    goal = "goal"  # toward a number of hours
    open = "open"  # no fixed end


class StructureMixin:
    """What a curriculum consists of, carried both by the library entry and by each
    enrollment's own copy of it.

    The lessons of a structure are the numbers 1 to lesson_count together with the
    numbers of its lesson rows. A curriculum created from a count alone stores no rows.
    """

    name: Mapped[str] = mapped_column(String(200))
    publisher: Mapped[str | None] = mapped_column(String(200), default=None)
    grade_level: Mapped[str | None] = mapped_column(String(50), default=None)
    description: Mapped[str | None] = mapped_column(String(1000), default=None)
    tracking: Mapped[TrackingMethod] = mapped_column(
        Enum(TrackingMethod, name="tracking_method"), default=TrackingMethod.lessons
    )
    lesson_count: Mapped[int | None] = mapped_column(Integer, default=None)
    goal_hours: Mapped[float | None] = mapped_column(Numeric(7, 2), default=None)


class LessonMixin:
    """The definition of one numbered lesson."""

    number: Mapped[int] = mapped_column(Integer)
    # Which lesson this is, whatever number it has. An enrollment's copy of a library
    # lesson has the same key.
    key: Mapped[uuid.UUID] = mapped_column(Uuid, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(200))
    unit: Mapped[str | None] = mapped_column(String(200), default=None)
    description: Mapped[str | None] = mapped_column(String(1000), default=None)
    estimated_minutes: Mapped[int | None] = mapped_column(Integer, default=None)
    # A list of {"name", "type", "points_possible"}, from which assignments are
    # created when wanted.
    assignment_templates: Mapped[list | None] = mapped_column(JSON, default=None)


class Curriculum(Base, UUIDPKMixin, TimestampMixin, StructureMixin):
    """An entry in the family's curriculum library: a template that enrollments copy."""

    __tablename__ = "curricula"

    family_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("families.id"), index=True)
    subject_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("subjects.id"), index=True)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)

    subject: Mapped["Subject"] = relationship()
    lessons: Mapped[list["CurriculumLesson"]] = relationship(
        cascade="all, delete-orphan", order_by="CurriculumLesson.number"
    )


class CurriculumLesson(Base, UUIDPKMixin, TimestampMixin, LessonMixin):
    __tablename__ = "curriculum_lessons"
    __table_args__ = (
        UniqueConstraint("curriculum_id", "number", name="uq_curriculum_lesson_number"),
        UniqueConstraint("curriculum_id", "key", name="uq_curriculum_lesson_key"),
    )

    curriculum_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("curricula.id"))
