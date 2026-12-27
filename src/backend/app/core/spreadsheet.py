"""Text in CSV files that a spreadsheet would run as a formula.

A cell starting with one of the characters below is read as a formula by common
spreadsheets, so such text is written with an apostrophe in front, which they show as
text. Text that already starts with apostrophes before such a character gets one more,
so that taking one away again always gives back what was written.
"""

from __future__ import annotations

import re

_NEEDS_APOSTROPHE = re.compile(r"'*[=+\-@\t\r\n＝＋－＠]")


def as_text(value):
    """A value as a CSV cell holds it. Only text is changed: numbers, negative ones
    included, stay numbers."""
    if isinstance(value, str) and _NEEDS_APOSTROPHE.match(value):
        return f"'{value}"
    return value


def from_text(value: str) -> str:
    """The reverse of as_text, for reading an exported file again."""
    if value.startswith("'") and _NEEDS_APOSTROPHE.match(value):
        return value[1:]
    return value
