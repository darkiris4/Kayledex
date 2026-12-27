"""one owner key per kind of attachment

The (type, id) pair on attachments becomes one nullable foreign key for each kind of
owner, exactly one of them set, deleting with the owner. A row whose owner no longer
exists cannot be carried over: it is dropped and named in the output, and its file stays
in the attachments directory.

Forward-only: restore a backup to go back.

Revision ID: c9d0e1f2a3b4
Revises: b8c9d0e1f2a3
Create Date: 2026-12-27 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c9d0e1f2a3b4'
down_revision: Union[str, None] = 'b8c9d0e1f2a3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# Kind of owner, its table and the column that now holds its id.
_OWNERS = (
    ('instruction_record', 'instruction_records', 'instruction_record_id'),
    ('assessment', 'assessments', 'assessment_id'),
    ('subject_note', 'subject_notes', 'subject_note_id'),
)


def upgrade() -> None:
    for kind, table, column in _OWNERS:
        op.add_column('attachments', sa.Column(column, sa.Uuid(), nullable=True))
        # The type is compared as text: a value added to the enum earlier in the same
        # transaction cannot be used as one.
        op.execute(
            f"UPDATE attachments SET {column} = associated_id "
            f"WHERE associated_type::text = '{kind}' "
            f"AND EXISTS (SELECT 1 FROM {table} WHERE {table}.id = attachments.associated_id)"
        )

    orphaned = "num_nonnulls(instruction_record_id, assessment_id, subject_note_id) = 0"
    rows = op.get_bind().execute(
        sa.text(
            "SELECT filename, storage_path, associated_type::text, associated_id "
            f"FROM attachments WHERE {orphaned}"
        )
    )
    for filename, storage_path, kind, owner in rows:
        print(
            f"Dropping the attachment {filename!r} of the missing {kind} {owner}; "
            f"its file is kept as {storage_path}"
        )
    op.execute(f"DELETE FROM attachments WHERE {orphaned}")

    for _, table, column in _OWNERS:
        op.create_foreign_key(
            f'attachments_{column}_fkey', 'attachments', table, [column], ['id'],
            ondelete='CASCADE',
        )
        op.create_index(f'ix_attachments_{column}', 'attachments', [column])
    op.create_check_constraint(
        'ck_attachments_one_owner',
        'attachments',
        'num_nonnulls(instruction_record_id, assessment_id, subject_note_id) = 1',
    )

    op.drop_index('ix_attachments_associated_type_associated_id', table_name='attachments')
    op.drop_column('attachments', 'associated_type')
    op.drop_column('attachments', 'associated_id')
    op.execute('DROP TYPE attachment_association_type')
