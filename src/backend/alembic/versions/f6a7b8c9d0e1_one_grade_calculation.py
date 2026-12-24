"""grade scale bands as lower cutoffs, and no per-assignment weight

A band is now just its lower cutoff, so the upper bound is dropped, as is the weight
column of assignments, which nothing read. Category weighting, stored on grade scales
but never applied before, starts out turned off so that no grade changes by surprise.
Stored category weights are kept.

Forward-only: restore a backup to go back.

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2026-12-24 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op


revision: str = 'f6a7b8c9d0e1'
down_revision: Union[str, None] = 'e5f6a7b8c9d0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_column('grade_scale_bands', 'max_percentage')
    op.drop_column('assessments', 'weight')
    op.execute("UPDATE grade_scales SET weighted = false WHERE weighted")


def downgrade() -> None:
    raise NotImplementedError('This migration only goes forward; restore a backup instead.')
