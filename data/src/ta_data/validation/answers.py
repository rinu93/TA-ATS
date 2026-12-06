"""Field-value validation, mirroring public.validate_answer() in
supabase/migrations/20261206000300_application_intake.sql.

tests/test_db_integration.py runs the same cases through Python and SQL and
asserts both agree, so the two implementations cannot drift silently."""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from ..models.ats import FieldOption
from ..models.common import FieldType

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_URL_RE = re.compile(r"^https?://\S+$", re.IGNORECASE)
_PHONE_RE = re.compile(r"^\+?[0-9 ()\-.]{6,25}$")
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

TEXT_MAX = 500
LONG_TEXT_MAX = 10_000


@dataclass(frozen=True, slots=True)
class FieldError:
    field: str
    message: str


def _is_blank(value: Any) -> bool:
    return (
        value is None
        or (isinstance(value, str) and value.strip() == "")
        or (isinstance(value, list) and len(value) == 0)
    )


def _is_number(value: Any) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def validate_value(
    field_type: FieldType,
    value: Any,
    *,
    required: bool = False,
    options: Sequence[FieldOption] = (),
) -> str | None:
    """Return an error message, or None when the value is acceptable."""
    if _is_blank(value):
        return "This field is required." if required else None

    allowed = {o.value for o in options}

    match field_type:
        case FieldType.NUMBER:
            return None if _is_number(value) else "Must be a number."
        case FieldType.BOOLEAN:
            return None if isinstance(value, bool) else "Must be yes or no."
        case FieldType.MULTI_SELECT:
            if not isinstance(value, list):
                return "Must be a list of options."
            if any(v not in allowed for v in value):
                return "Contains an option that is not allowed."
            return None

    if not isinstance(value, str):
        return "Must be text."

    match field_type:
        case FieldType.SINGLE_SELECT:
            return None if value in allowed else "Not an allowed option."
        case FieldType.DATE:
            if not _DATE_RE.match(value):
                return "Must be a date (YYYY-MM-DD)."
            try:
                dt.date.fromisoformat(value)
            except ValueError:
                return "Must be a valid date."
            return None
        case FieldType.EMAIL:
            return None if _EMAIL_RE.match(value) else "Must be a valid email address."
        case FieldType.URL:
            return (
                None
                if _URL_RE.match(value)
                else "Must be a link starting with http:// or https://."
            )
        case FieldType.PHONE:
            return None if _PHONE_RE.match(value) else "Must be a valid phone number."
        case FieldType.LONG_TEXT:
            return None if len(value) <= LONG_TEXT_MAX else "Must be 10,000 characters or fewer."
        case _:
            return None if len(value) <= TEXT_MAX else "Must be 500 characters or fewer."


def validate_custom_fields(
    values: Mapping[str, Any],
    definitions: Mapping[str, Any],
    *,
    enforce_required: bool = True,
) -> list[FieldError]:
    """Validate a custom_fields dict against {key: CustomFieldDefinition}."""
    errors: list[FieldError] = [
        FieldError(k, "Unknown custom field.") for k in values if k not in definitions
    ]
    for key, d in definitions.items():
        msg = validate_value(
            d.field_type,
            values.get(key),
            required=enforce_required and d.is_required,
            options=d.options,
        )
        if msg:
            errors.append(FieldError(key, msg))
    return errors
