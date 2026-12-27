"""what a partial day counts as

A family setting for what a day marked partial adds to a number of school days. Existing
families keep counting it as a full day.

Forward-only: restore a backup to go back.

Revision ID: d0e1f2a3b4c5
Revises: c9d0e1f2a3b4
Create Date: 2026-12-27 11:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd0e1f2a3b4c5'
down_revision: Union[str, None] = 'c9d0e1f2a3b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    kind = sa.Enum('full', 'half', 'none', name='partial_day_count')
    kind.create(op.get_bind())
    op.add_column(
        'settings',
        sa.Column('partial_day_count', kind, nullable=False, server_default='full'),
    )
