"""pace and target date

Adds an enrollment's optional target date and the family's choice of whether pace is
shown. No target is set for existing data; pace is shown until turned off.

Forward-only: restore a backup to go back.

Revision ID: e5a8c1d64f79
Revises: d4f7b0c53e68
Create Date: 2026-12-27 13:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = 'e5a8c1d64f79'
down_revision: Union[str, None] = 'd4f7b0c53e68'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('enrollments', sa.Column('target_date', sa.Date(), nullable=True))
    op.add_column(
        'settings',
        sa.Column('pace_shown', sa.Boolean(), nullable=False, server_default='true'),
    )
