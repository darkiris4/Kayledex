"""The lesson list of a curriculum as CSV, and the reverse: a pasted or imported list,
either that CSV or one lesson name per line."""

from __future__ import annotations

import csv
import io
import uuid

from app.core.spreadsheet import as_text, from_text
from app.models import AssessmentType

COLUMNS = ["number", "unit", "name", "description", "estimated_minutes", "assignments", "key"]
TEMPLATE_SEPARATOR = "|"


class LessonListError(ValueError):
    pass


def _format_template(template: dict) -> str:
    points = template.get("points_possible")
    text = f"{template['name']}:{template.get('type') or AssessmentType.assignment.value}"
    return f"{text}:{points:g}" if points is not None else text


def _parse_template(text: str) -> dict:
    types = {t.value for t in AssessmentType}
    parts = [part.strip() for part in text.split(":")]
    points = None
    if len(parts) >= 3 and parts[-2] in types:
        try:
            points = float(parts[-1])
            parts = parts[:-1]
        except ValueError:
            pass
    kind = AssessmentType.assignment.value
    if len(parts) >= 2 and parts[-1] in types:
        kind = parts.pop()
    return {"name": ":".join(parts), "type": kind, "points_possible": points}


def write_csv(lessons: list[dict]) -> str:
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=COLUMNS)
    writer.writeheader()
    for lesson in lessons:
        row = {column: lesson.get(column) for column in COLUMNS}
        row["assignments"] = TEMPLATE_SEPARATOR.join(
            _format_template(t) for t in lesson.get("assignment_templates") or []
        )
        writer.writerow({column: as_text(value) for column, value in row.items()})
    return output.getvalue()


def _whole_number(value: str, column: str, line: int) -> int | None:
    if not value:
        return None
    if not value.isdigit():
        raise LessonListError(f"Line {line}: {column} must be a whole number")
    return int(value)


def _key(value: str, line: int) -> str | None:
    if not value:
        return None
    try:
        return str(uuid.UUID(value))
    except ValueError:
        raise LessonListError(f"Line {line}: key is not one from an exported list") from None


def _is_header(cells: list[str]) -> bool:
    names = [cell.strip().lower() for cell in cells]
    return "name" in names and all(name in COLUMNS for name in names if name)


def read_lessons(text: str) -> list[dict]:
    """Lessons in order of number. A lesson without a number takes the one after the
    lesson before it."""
    text = text.lstrip("\ufeff")
    lines = text.splitlines()
    first = next((line for line in lines if line.strip()), None)
    if first is None:
        return []

    if _is_header(next(csv.reader([first]))):
        reader = csv.DictReader(io.StringIO(text.lstrip("\r\n")))
        records = [
            (
                reader.line_num,
                {
                    (k or "").strip().lower(): from_text((v or "").strip()).strip()
                    for k, v in row.items()
                    if k
                },
            )
            for row in reader
        ]
    else:
        records = [(i, {"name": line.strip()}) for i, line in enumerate(lines, start=1)]

    lessons: list[dict] = []
    seen: set[int] = set()
    previous = 0
    for line, record in records:
        if not any(record.values()):
            continue
        number = _whole_number(record.get("number", ""), "number", line)
        if number is None:
            number = previous + 1
        if number < 1:
            raise LessonListError(f"Line {line}: number must be 1 or more")
        if number in seen:
            raise LessonListError(f"Line {line}: lesson {number} appears twice")
        seen.add(number)
        previous = number
        templates = [
            _parse_template(part)
            for part in record.get("assignments", "").split(TEMPLATE_SEPARATOR)
            if part.strip()
        ]
        lessons.append(
            {
                "number": number,
                "name": record.get("name") or f"Lesson {number}",
                "unit": record.get("unit") or None,
                "description": record.get("description") or None,
                "estimated_minutes": _whole_number(
                    record.get("estimated_minutes", ""), "estimated_minutes", line
                ),
                "assignment_templates": templates or None,
                "key": _key(record.get("key", ""), line),
            }
        )
    return sorted(lessons, key=lambda lesson: lesson["number"])
