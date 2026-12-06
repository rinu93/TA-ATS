"""Field validation cases come from shared/validation-cases.json, which is also run
against the SQL implementation (test_db_integration.py) and the TypeScript one
(apps/web/src/lib/careers/validation.test.ts)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from ta_data.models.ats import FieldOption
from ta_data.models.common import FieldType
from ta_data.validation import validate_value

_SHARED = json.loads(
    (Path(__file__).resolve().parents[2] / "shared" / "validation-cases.json").read_text()
)
OPTS = [FieldOption(**o) for o in _SHARED["options"]]


def _value(case: dict[str, Any]) -> Any:
    if "value_repeat" in case:
        return case["value_repeat"]["char"] * case["value_repeat"]["count"]
    return case["value"]


CASES: list[tuple[FieldType, Any, bool, bool]] = [
    (FieldType(c["field_type"]), _value(c), c["required"], c["expect_error"])
    for c in _SHARED["cases"]
]


@pytest.mark.parametrize(("ftype", "value", "required", "expect_error"), CASES)
def test_validate_value(ftype: FieldType, value: Any, required: bool, expect_error: bool) -> None:
    result = validate_value(ftype, value, required=required, options=OPTS)
    assert (result is not None) == expect_error, result
