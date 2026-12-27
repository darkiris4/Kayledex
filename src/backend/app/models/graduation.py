from __future__ import annotations

import uuid

from sqlalchemy import Column, ForeignKey, Numeric, String, Table
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPKMixin

graduation_category_subjects = Table(
    "graduation_category_subjects",
    Base.metadata,
    Column(
        "category_id",
        ForeignKey("graduation_categories.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column("subject_id", ForeignKey("subjects.id", ondelete="CASCADE"), primary_key=True),
)


class GraduationCategory(Base, UUIDPKMixin, TimestampMixin):
    """A line of a student's graduation plan: credits wanted from the courses of some
    subjects. It is the family's own goal, not a regulatory requirement."""

    __tablename__ = "graduation_categories"

    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("students.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    credits: Mapped[float] = mapped_column(Numeric(4, 2))

    subjects: Mapped[list["Subject"]] = relationship(secondary=graduation_category_subjects)
