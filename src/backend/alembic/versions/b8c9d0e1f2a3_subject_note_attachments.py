"""attachments on subject notes

A subject note can carry attachments, as an activity or an assignment can.

Forward-only: restore a backup to go back.

Revision ID: b8c9d0e1f2a3
Revises: a7b8c9d0e1f2
Create Date: 2026-12-24 20:00:00.000000

"""
from typing import Sequence, Union

from alembic import op


revision: str = 'b8c9d0e1f2a3'
down_revision: Union[str, None] = 'a7b8c9d0e1f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TYPE attachment_association_type ADD VALUE IF NOT EXISTS 'subject_note'")
