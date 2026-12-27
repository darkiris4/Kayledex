"""Run on the server to recover from a lost password:

    python -m app.password off   turns sign-in off
    python -m app.password set   sets a new password, typed at a prompt

Either one signs every browser out.
"""

from __future__ import annotations

import argparse
import getpass
import sys

from app.core import sign_in
from app.core.db import SessionLocal


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m app.password", description="Recover the sign-in.")
    parser.add_argument("action", choices=["off", "set"])
    action = parser.parse_args(arguments).action

    password = None
    if action == "set":
        password = getpass.getpass("New password: ")
        if not sign_in.MIN_PASSWORD_LENGTH <= len(password) <= sign_in.MAX_PASSWORD_LENGTH:
            sys.exit(f"The password needs at least {sign_in.MIN_PASSWORD_LENGTH} characters.")
        if getpass.getpass("Again: ") != password:
            sys.exit("The two passwords differ.")

    with SessionLocal() as db:
        if password is None:
            sign_in.turn_off(db)
        else:
            sign_in.set_password(db, password)
        db.commit()
    print("Sign-in is off." if password is None else "Sign-in is on with the new password.")


if __name__ == "__main__":
    main()
