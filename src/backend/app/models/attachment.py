from __future__ import annotations

import enum
import uuid

from sqlalchemy import CheckConstraint, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPKMixin


class AttachmentAssociationType(str, enum.Enum):
    """The kinds of record that can own an attachment, as the API names them."""

    instruction_record = "instruction_record"
    assessment = "assessment"
    subject_note = "subject_note"


# The key column holding each kind of owner.
OWNER_COLUMNS = {
    AttachmentAssociationType.instruction_record: "instruction_record_id",
    AttachmentAssociationType.assessment: "assessment_id",
    AttachmentAssociationType.subject_note: "subject_note_id",
}


class Attachment(Base, UUIDPKMixin, TimestampMixin):
    """A stored file belonging to exactly one activity, assignment or subject note.
    Deleting the owner deletes the row; `app.core.attachments` removes the file.
    """

    __tablename__ = "attachments"
    __table_args__ = (
        CheckConstraint(
            "num_nonnulls(instruction_record_id, assessment_id, subject_note_id) = 1",
            name="ck_attachments_one_owner",
        ),
    )

    filename: Mapped[str] = mapped_column(String(255))
    storage_path: Mapped[str] = mapped_column(String(500))
    content_type: Mapped[str] = mapped_column(String(100))
    instruction_record_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("instruction_records.id", ondelete="CASCADE"), index=True, default=None
    )
    assessment_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("assessments.id", ondelete="CASCADE"), index=True, default=None
    )
    subject_note_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("subject_notes.id", ondelete="CASCADE"), index=True, default=None
    )

    @property
    def associated_type(self) -> AttachmentAssociationType:
        return next(kind for kind, column in OWNER_COLUMNS.items() if getattr(self, column))

    @property
    def associated_id(self) -> uuid.UUID:
        return getattr(self, OWNER_COLUMNS[self.associated_type])
