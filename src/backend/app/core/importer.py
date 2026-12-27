"""Reads an export of one family back in as a new family.

The file may come from anywhere, so nothing in it is trusted. No name in it is used as a
path, every reference has to point at a record in the same file, so that nothing can
attach to records already here, and the whole import is one transaction.

Every record gets a new id. Columns are read by the names the database has, so a column
added later is carried without a change here, and one missing from an older export takes
its default.
"""

from __future__ import annotations

import enum
import hashlib
import io
import json
import math
import uuid
import zipfile
from dataclasses import dataclass, field
from datetime import date, datetime, time
from decimal import Decimal
from pathlib import Path, PurePosixPath

from sqlalchemy import ARRAY, JSON, Boolean, Date, DateTime, Integer, Numeric, String, Time, Uuid
from sqlalchemy import Enum as SqlEnum
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError, StatementError
from sqlalchemy.orm import Session

from app.core.config import settings as app_config
from app.core.files import entry_filename, is_readable_image
from app.curriculum.official import work_of
from app.grading.seed import ensure_default_scale
from app.models import (
    Attachment,
    AttachmentAssociationType,
    Base,
    ComplianceProfile,
    ComplianceRequirement,
    CourseRecord,
    Family,
    graduation_category_subjects,
    subject_compliance_mappings,
)
from app.models.attachment import OWNER_COLUMNS
from app.schemas.curriculum import MAX_LESSONS, AssignmentTemplate

# Raised when a change to the export would be misread by the code before the change.
FORMAT_VERSION = 1

MAX_ENTRIES = 20_000
MAX_DIRECTORY_BYTES = 8 * 1024 * 1024
MAX_DATA_BYTES = 50 * 1024 * 1024
MAX_ROWS = 500_000
# The limits of the uploads the files first came through.
MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_REPORT_BYTES = 50 * 1024 * 1024

_ATTACHMENT_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
}
_IMAGE_SUFFIXES = {".jpg", ".png", ".gif", ".webp"}

# Ranges for numbers that the app counts through or divides by.
_RANGES = {
    "lesson_count": (0, 100_000),
    "number": (1, 100_000),
    "lesson_number": (0, 100_000),
    "goal_hours": (0, 100_000),
    "hours_per_credit": (1, 1000),
    "duration_minutes": (0, 1_000_000),
    "estimated_minutes": (0, 100_000),
    "points_earned": (0, 999_999.99),
    "points_possible": (0, 999_999.99),
    "credit": (0, 99),
    "credits": (0, 99),
    "credit_earned": (0, 99),
}
_MAX_SCHOOL_YEAR_DAYS = 366


class ImportRefused(ValueError):
    """The file cannot be imported. The message is shown to the family."""


@dataclass
class ImportResult:
    family_name: str
    family_id: uuid.UUID | None = None
    student_ids: list[uuid.UUID] = field(default_factory=list)
    students: list[str] = field(default_factory=list)
    counts: dict[str, int] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    name_in_use: bool = False


class _Export:
    """The records of an uploaded file, and the files packed with them."""

    def __init__(self, path: Path, max_unpacked: int) -> None:
        self.archive: zipfile.ZipFile | None = None
        self.entries: dict[str, zipfile.ZipInfo] = {}
        if zipfile.is_zipfile(path):
            self._open(path, max_unpacked)
            raw = self.read("data.json", MAX_DATA_BYTES)
            if raw is None:
                raise ImportRefused("This archive holds no data.json, so it is not an export.")
        else:
            if path.stat().st_size > MAX_DATA_BYTES:
                raise ImportRefused("The file is neither a backup archive nor an export of data.")
            raw = path.read_bytes()
        try:
            data = json.loads(raw.decode("utf-8-sig"))
        except (ValueError, RecursionError):
            raise ImportRefused("The file is neither a backup archive nor an export of data.") from None
        if not isinstance(data, dict) or not isinstance(data.get("family"), dict):
            raise ImportRefused("The file is not a Kayledex export.")
        self.data = data

    def _open(self, path: Path, max_unpacked: int) -> None:
        # The list of entries is held in memory whole, so its size is checked first.
        with path.open("rb") as upload:
            end = zipfile._EndRecData(upload)
        if end is None or end[zipfile._ECD_SIZE] > MAX_DIRECTORY_BYTES:
            raise ImportRefused("The archive holds too many files.")
        try:
            self.archive = zipfile.ZipFile(path)
        except (zipfile.BadZipFile, OSError, ValueError, NotImplementedError):
            raise ImportRefused("The archive is damaged.") from None
        infos = self.archive.infolist()
        if len(infos) > MAX_ENTRIES:
            raise ImportRefused("The archive holds too many files.")
        if sum(info.file_size for info in infos) > max_unpacked:
            raise ImportRefused("The archive unpacks to more than an import may hold.")
        for info in infos:
            name = info.filename
            parts = PurePosixPath(name).parts
            if name.startswith("/") or "\\" in name or ".." in parts or name in self.entries:
                raise ImportRefused("The archive holds a file name that no export has.")
            # The other methods can unpack without bound before a limit is looked at.
            if info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                raise ImportRefused("The archive is compressed in a way that no export is.")
            self.entries[name] = info

    def read(self, name: str, limit: int) -> bytes | None:
        """A packed file's contents, or nothing if there is no such file. No more than
        the limit is ever unpacked."""
        info = self.entries.get(name)
        if info is None or self.archive is None:
            return None
        try:
            with self.archive.open(info) as entry:
                contents = entry.read(limit + 1)
        except (zipfile.BadZipFile, OSError, RuntimeError, NotImplementedError, EOFError, ValueError):
            raise ImportRefused("The archive is damaged.") from None
        except Exception as error:  # the decompressor's own errors
            raise ImportRefused("The archive is damaged.") from error
        if len(contents) > limit:
            raise ImportRefused(f"A file in the archive is too large: {name[:100]}")
        return contents

    def rows(self, key: str) -> list[dict]:
        rows = self.data.get(key) or []
        if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
            raise ImportRefused(f"The export's {key.replace('_', ' ')} are not a list of records.")
        return rows


def _text(value, limit: int | None = None) -> str:
    if not isinstance(value, str) or "\0" in value or (limit and len(value) > limit):
        raise ValueError
    value.encode()  # a lone surrogate cannot be stored
    return value


def _number(value) -> float | int:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError
    return value


def _json_value(column: str, value):
    """The stored JSON columns, each in the one shape the app reads."""
    if column == "assignment_templates":
        return [AssignmentTemplate.model_validate(item).model_dump(mode="json") for item in value]
    if column == "bands":
        return [
            {"letter": _text(band["letter"], 5), "min_percentage": _number(band["min_percentage"])}
            for band in value
        ]
    if column == "calendar_status_colors":
        return {_text(key, 50): _text(colour, 50) for key, colour in value.items()}
    if column == "completion_summary":
        return {
            _text(key, 50): None if item is None else _number(item)
            if not isinstance(item, str) else _text(item, 20)
            for key, item in value.items()
        }
    raise ValueError


def _value(column, value):
    """A value from the file in the form the column stores."""
    kind = column.type
    if value is None:
        if not column.nullable:
            raise ValueError
        return None
    if isinstance(kind, SqlEnum):
        return kind.enum_class(value) if kind.enum_class else _text(value)
    if isinstance(kind, Uuid):
        return uuid.UUID(_text(value))
    if isinstance(kind, DateTime):
        return datetime.fromisoformat(_text(value))
    if isinstance(kind, Date):
        return date.fromisoformat(_text(value))
    if isinstance(kind, Time):
        return time.fromisoformat(_text(value))
    if isinstance(kind, Boolean):
        if not isinstance(value, bool):
            raise ValueError
        return value
    if isinstance(kind, (Integer, Numeric)):
        number = _number(value)
        low, high = _RANGES.get(column.name, (-1_000_000_000, 1_000_000_000))
        if not low <= number <= high or (isinstance(kind, Integer) and number != int(number)):
            raise ValueError
        return int(number) if isinstance(kind, Integer) else Decimal(str(number))
    if isinstance(kind, String):
        return _text(value, kind.length)
    if isinstance(kind, ARRAY):  # the weekdays of a routine item
        if not isinstance(value, list) or not all(day in range(7) for day in value):
            raise ValueError
        return [int(day) for day in value]
    if isinstance(kind, JSON):
        return _json_value(column.name, value)
    raise ValueError


class _Importer:
    def __init__(self, export: _Export, db: Session, write_files: bool) -> None:
        self.export = export
        self.db = db
        self.write_files = write_files
        self.written: list[Path] = []
        self.stored_bytes = 0
        self.stored_files = 0
        # New id by table and by the id in the file.
        self.ids: dict[str, dict[str, uuid.UUID]] = {}
        self.models = {m.local_table.name: m.class_ for m in Base.registry.mappers}
        self.result = ImportResult(family_name="")
        self.missing_files = 0
        self.rows_read = 0

    def warn(self, message: str) -> None:
        if message not in self.result.warnings:
            self.result.warnings.append(message)

    def reference(self, table: str, old) -> uuid.UUID:
        new = self.ids.get(table, {}).get(old) if isinstance(old, str) else None
        if new is None:
            raise ImportRefused(
                f"A record refers to one of the {table.replace('_', ' ')} "
                "that is not in the export."
            )
        return new

    def build(self, table_name: str, row: dict, **given):
        """A new record from a row of the file. `given` holds the columns that are
        worked out rather than read."""
        self.rows_read += 1
        if self.rows_read > MAX_ROWS:
            raise ImportRefused("The export holds more records than an import may.")
        model = self.models[table_name]
        values = {}
        for column in model.__table__.columns:
            name = column.name
            if name in given:
                values[name] = given[name]
            elif column.primary_key:
                values[name] = uuid.uuid4()
                old = row.get(name)
                if isinstance(old, str):
                    if old in self.ids.setdefault(table_name, {}):
                        raise ImportRefused("The export holds the same record twice.")
                    self.ids[table_name][old] = values[name]
            elif column.foreign_keys and name in row:
                target = next(iter(column.foreign_keys)).column.table.name
                values[name] = None if row[name] is None and column.nullable else (
                    self.reference(target, row[name])
                )
            elif name in row:
                # A column added with a default may be null in an older export.
                if row[name] is None and not column.nullable:
                    continue
                try:
                    values[name] = _value(column, row[name])
                except (ValueError, TypeError, KeyError, AttributeError, ArithmeticError):
                    raise ImportRefused(
                        f"A value of {name.replace('_', ' ')} in the {table_name.replace('_', ' ')} "
                        "is not one the app stores."
                    ) from None
            elif not column.nullable and column.default is None and column.server_default is None:
                raise ImportRefused(
                    f"A record of the {table_name.replace('_', ' ')} has no {name.replace('_', ' ')}."
                )
        record = model(**values)
        self.db.add(record)
        return record

    def table(self, name: str, key: str | None = None, **given) -> list:
        records = [self.build(name, row, **given) for row in self.export.rows(key or name)]
        self.db.flush()
        return records

    def store(self, contents: bytes, name: str) -> None:
        # Many records may name one packed file, which is then copied once for each.
        self.stored_bytes += len(contents)
        self.stored_files += 1
        if self.stored_bytes > _max_unpacked() or self.stored_files > MAX_ENTRIES:
            raise ImportRefused("The archive unpacks to more than an import may hold.")
        if not self.write_files:
            return
        directory = Path(app_config.attachments_dir)
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / name
        self.written.append(path)
        path.write_bytes(contents)

    def image(self, entry: str, old_name, prefix: str) -> str | None:
        """Stores a packed photo or logo under a new name, and returns the name."""
        if not isinstance(old_name, str):
            return None
        contents = self.export.read(f"{entry}/{old_name}", MAX_IMAGE_BYTES)
        suffix = PurePosixPath(old_name).suffix.lower()
        if contents is None:
            self.missing_files += 1
            return None
        if suffix not in _IMAGE_SUFFIXES or not is_readable_image(contents):
            raise ImportRefused("A photo or logo in the archive is not an image.")
        name = f"{prefix}-{uuid.uuid4()}{suffix}"
        self.store(contents, name)
        return name

    def run(self) -> ImportResult:
        export, db = self.export, self.db
        version = export.data.get("format_version", 1)
        if not isinstance(version, int) or version > FORMAT_VERSION:
            raise ImportRefused(
                "This export was made by a newer version of Kayledex. Update this "
                "installation first."
            )
        if "courses" in export.data or "curricula" not in export.data:
            raise ImportRefused(
                "This export is from Kayledex 0.1, which cannot be imported. Restore that "
                "installation from a whole-server backup, or upgrade it and export again."
            )

        family_row = export.data["family"]
        existing = db.scalars(select(Family.name)).all()
        family = self.build("families", family_row)
        db.flush()
        self.result.family_name = family.name
        self.result.name_in_use = family.name in existing
        family_id = family.id

        students = []
        for row in export.rows("students"):
            photo = self.image("student_photos", row.get("photo_path"), "student-photo")
            students.append(
                self.build("students", row, family_id=family_id, photo_path=photo)
            )
        db.flush()
        self.table("subjects", family_id=family_id)
        self.school_years()
        self.grade_scales(family_id)
        self.settings(family)
        self.table("curricula", family_id=family_id)
        self.table("curriculum_lessons")
        self.enrollments()
        self.table("enrollment_lessons")
        self.table("lesson_progress")
        self.table("enrollment_status_events")
        self.table("school_days")
        self.table("instruction_records")
        self.table("assessments")
        self.table("subject_notes")
        self.table("reading_log_entries")
        self.table("course_records")
        self.table("course_record_versions")
        self.archived_reports()
        self.table("reporting_periods", family_id=family_id)
        self.table("graduation_categories")
        self.category_subjects()
        self.table("routine_items")
        self.table("routine_skips")
        self.attachments()
        self.requirement_mappings()
        self.refresh_fingerprints()

        if self.missing_files:
            self.warn(
                f"{self.missing_files} file(s) are not in this export and are left out. A "
                "full backup archive carries them; a JSON export does not."
            )
        self.result.students = [student.name for student in students]
        self.result.student_ids = [student.id for student in students]
        self.result.family_id = family_id
        self.result.counts = {
            "curricula": len(export.rows("curricula")),
            "activities": len(export.rows("instruction_records")),
            "assignments": len(export.rows("assessments")),
            "course records": len(export.rows("course_records")),
            "notes": len(export.rows("subject_notes")),
            "books": len(export.rows("reading_log_entries")),
            "files": sum(1 for name in export.entries if name != "data.json" and not name.endswith("/")),
        }
        return self.result

    def school_years(self) -> None:
        profiles = {
            (p.state_code, p.version): p.id for p in self.db.scalars(select(ComplianceProfile))
        }
        known = set(profiles.values())
        named = {
            row.get("id"): (row.get("state_code"), row.get("version"))
            for row in self.export.rows("compliance_profiles")
        }
        for row in self.export.rows("school_years"):
            old = row.get("compliance_profile_id")
            profile = None
            if old is not None:
                if old in named:
                    profile = profiles.get(tuple(map(str, named[old])))
                else:
                    profile = next((i for i in known if str(i) == old), None)
                if profile is None:
                    self.warn(
                        "A school year's state requirements are not on this installation. "
                        "Choose them again under Records."
                    )
            year = self.build("school_years", row, compliance_profile_id=profile)
            if not 0 <= (year.end_date - year.start_date).days < _MAX_SCHOOL_YEAR_DAYS:
                raise ImportRefused("A school year's dates are not a year or less in order.")
        self.db.flush()

    def grade_scales(self, family_id: uuid.UUID) -> None:
        scales = self.export.rows("grade_scales")
        for row in scales:
            self.build("grade_scales", row, family_id=family_id)
        self.db.flush()
        for row in scales:
            scale = self.ids.get("grade_scales", {}).get(row.get("id"))
            for key, table in (("bands", "grade_scale_bands"), ("category_weights", "grade_category_weights")):
                for item in row.get(key) or []:
                    if not isinstance(item, dict) or scale is None:
                        raise ImportRefused("A grade scale in the export is not complete.")
                    self.build(table, item, grade_scale_id=scale)
        self.db.flush()

    def settings(self, family: Family) -> None:
        row = self.export.data.get("settings")
        if isinstance(row, dict):
            logo = self.image("report_logo", row.get("report_branding_logo_path"), "report-logo")
            self.build("settings", row, family_id=family.id, report_branding_logo_path=logo)
            self.db.flush()
        ensure_default_scale(family, self.db)
        self.db.flush()

    def enrollments(self) -> None:
        rows = self.export.rows("enrollments")
        # A predecessor may come later in the list, so it is set once all are stored.
        records = [self.build("enrollments", row, predecessor_id=None) for row in rows]
        self.db.flush()
        for row, record in zip(rows, records):
            if row.get("predecessor_id") is not None:
                record.predecessor_id = self.reference("enrollments", row["predecessor_id"])
        self.db.flush()

    def archived_reports(self) -> None:
        for row in self.export.rows("archived_reports"):
            old = row.get("storage_path")
            contents = self.export.read(f"archived_reports/{old}", MAX_REPORT_BYTES)
            if contents is None:
                self.missing_files += 1
                continue
            if not contents.startswith(b"%PDF") or hashlib.sha256(contents).hexdigest() != row.get("sha256"):
                raise ImportRefused("An archived report does not match the hash recorded for it.")
            name = f"archive-{uuid.uuid4()}.pdf"
            self.store(contents, name)
            self.build("archived_reports", row, storage_path=name)
        self.db.flush()

    def category_subjects(self) -> None:
        pairs = {
            (
                self.reference("graduation_categories", row.get("category_id")),
                self.reference("subjects", row.get("subject_id")),
            )
            for row in self.export.rows("graduation_category_subjects")
        }
        if pairs:
            self.db.execute(
                graduation_category_subjects.insert(),
                [{"category_id": c, "subject_id": s} for c, s in pairs],
            )

    def attachments(self) -> None:
        files = {}
        for name in self.export.entries:
            folder, _, rest = name.partition("/")
            if folder == "attachments":
                files[rest.partition("_")[0]] = name
        for row in self.export.rows("attachments"):
            suffix = _ATTACHMENT_TYPES.get(str(row.get("content_type")))
            entry = files.get(str(row.get("id")))
            contents = self.export.read(entry, MAX_ATTACHMENT_BYTES) if entry else None
            try:
                kind = AttachmentAssociationType(row.get("associated_type"))
            except ValueError:
                raise ImportRefused("An attachment belongs to no record the app knows.") from None
            table = {
                AttachmentAssociationType.instruction_record: "instruction_records",
                AttachmentAssociationType.assessment: "assessments",
                AttachmentAssociationType.subject_note: "subject_notes",
            }[kind]
            owner = self.reference(table, row.get("associated_id"))
            if contents is None:
                self.missing_files += 1
                continue
            if suffix is None:
                raise ImportRefused("An attachment is of a type that cannot be uploaded.")
            name = f"{uuid.uuid4()}{suffix}"
            self.store(contents, name)
            try:
                filename = entry_filename(_text(row.get("filename")))
            except ValueError:
                raise ImportRefused("An attachment has no usable file name.") from None
            self.db.add(
                Attachment(
                    filename=filename,
                    storage_path=name,
                    content_type=row["content_type"],
                    **{OWNER_COLUMNS[kind]: owner},
                )
            )
        self.db.flush()

    def requirement_mappings(self) -> None:
        """Requirements are seeded in each installation with ids of its own, so they are
        found by the profile and their wording."""
        found = {
            (profile.state_code, profile.version, requirement.type.value, requirement.label): requirement.id
            for requirement, profile in self.db.execute(
                select(ComplianceRequirement, ComplianceProfile).join(
                    ComplianceProfile, ComplianceProfile.id == ComplianceRequirement.profile_id
                )
            )
        }
        pairs = set()
        for row in self.export.rows("subject_requirement_mappings"):
            subject = self.reference("subjects", row.get("subject_id"))
            key = tuple(
                str(row.get(name))
                for name in ("state_code", "profile_version", "requirement_type", "requirement_label")
            )
            if key in found:
                pairs.add((subject, found[key]))
            else:
                self.warn(
                    "A subject was mapped to a state requirement that is not on this "
                    "installation. Map it again under Records."
                )
        if pairs:
            self.db.execute(
                subject_compliance_mappings.insert(),
                [{"subject_id": s, "compliance_requirement_id": r} for s, r in pairs],
            )

    def refresh_fingerprints(self) -> None:
        """A finalised record notes its work by ids. Where the work still matched in the
        old installation, the note is made again from the new ids, so that the record is
        not shown as changed."""
        originals = {
            str(new): old for old, new in self.ids.get("assessments", {}).items()
        }
        self.db.expire_all()
        for new_id in self.ids.get("course_records", {}).values():
            record = self.db.get(CourseRecord, new_id)
            if not record.versions:
                continue
            before = work_of(record, self.db, ids=originals).fingerprint
            now = work_of(record, self.db).fingerprint
            for version in record.versions:
                if version.fingerprint == before:
                    version.fingerprint = now
        self.db.flush()


def _max_unpacked() -> int:
    return 2 * app_config.import_max_mb * 1024 * 1024


def import_export(path: Path, db: Session, *, preview: bool) -> ImportResult:
    """Adds the family in the file. With `preview` everything is checked the same way and
    then undone, and no file is written."""
    export = _Export(path, max_unpacked=_max_unpacked())
    importer = _Importer(export, db, write_files=not preview)
    try:
        result = importer.run()
        if preview:
            db.rollback()
            result.family_id, result.student_ids = None, []
        else:
            db.commit()
    except BaseException as error:
        db.rollback()
        for file in importer.written:
            file.unlink(missing_ok=True)
        # A value of an unexpected shape, such as a list where an id belongs, fails in
        # whichever step reads it first.
        misshapen = (TypeError, ValueError, KeyError, AttributeError, ArithmeticError)
        if isinstance(error, ImportRefused):
            raise
        if isinstance(error, (SQLAlchemyError, StatementError, RecursionError, *misshapen)):
            raise ImportRefused("The records in the export do not fit together.") from error
        raise
    finally:
        if export.archive:
            export.archive.close()
    return result
