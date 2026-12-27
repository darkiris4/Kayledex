"""optional shared sign-in

Adds the tables for one shared password and the browsers signed in with it. Both start
empty, so sign-in stays off until it is turned on.

Forward-only: restore a backup to go back.

Revision ID: f6b9d2e75a80
Revises: e5a8c1d64f79
Create Date: 2026-12-27 14:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = 'f6b9d2e75a80'
down_revision: Union[str, None] = 'e5a8c1d64f79'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'sign_in',
        sa.Column('id', sa.Integer(), autoincrement=False, nullable=False),
        sa.Column('password_hash', sa.String(length=200), nullable=False),
        sa.Column('read_token_hash', sa.String(length=64), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint('id = 1', name='ck_sign_in_single_row'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table(
        'sign_in_sessions',
        sa.Column('token_hash', sa.String(length=64), nullable=False),
        sa.Column('csrf_token', sa.String(length=64), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('token_hash'),
    )


def downgrade() -> None:
    raise NotImplementedError("Restore a backup to go back.")
