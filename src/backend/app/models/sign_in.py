from __future__ import annotations

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class SignIn(Base, TimestampMixin):
    """The one password of an installation. Sign-in is off while there is no row. It
    belongs to the installation and not to a family, so it is in whole-server backups
    only and is kept by a factory reset."""

    __tablename__ = "sign_in"
    __table_args__ = (CheckConstraint("id = 1", name="ck_sign_in_single_row"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False, default=1)
    password_hash: Mapped[str] = mapped_column(String(200))
    # SHA-256 of the token that reads the dashboard summary without signing in.
    read_token_hash: Mapped[str | None] = mapped_column(String(64), default=None)


class SignInSession(Base, TimestampMixin):
    """A browser that has signed in. Only a hash of its cookie is kept."""

    __tablename__ = "sign_in_sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    csrf_token: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
