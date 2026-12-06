from __future__ import annotations

import datetime as dt
import json
from pathlib import Path
from typing import Any

import pytest
import yaml

from ta_data.cli import main
from ta_data.content import CONTENT_FILES, ContentBundle, ContentError, load_content
from ta_data.export import build_fixtures, build_seed_sql, sql_literal
from ta_data.models.common import stable_id


def _write(tmp: Path, raw: dict[str, Any]) -> Path:
    for name, keys in CONTENT_FILES.items():
        (tmp / name).write_text(yaml.safe_dump({k: raw[k] for k in keys if k in raw}))
    return tmp


def test_sample_content_is_valid(content: ContentBundle) -> None:
    assert content.company.name
    assert any(j.status.value == "open" for j in content.jobs)


@pytest.mark.parametrize(
    ("mutate", "expected"),
    [
        (lambda r: r["jobs"][0].update(department="nope"), "unknown department 'nope'"),
        (lambda r: r["jobs"][0]["locations"].append("mars"), "unknown location 'mars'"),
        (lambda r: r["jobs"][0].update(pipeline="nope"), "unknown pipeline 'nope'"),
        (lambda r: r["jobs"].append(dict(r["jobs"][0])), "duplicate job values"),
        (lambda r: r["testimonials"][0].update(location="nope"), "unknown location 'nope'"),
        (
            lambda r: r["jobs"][0]["custom_fields"].pop("cost_center"),
            "'cost_center': This field is required",
        ),
        (
            lambda r: r["jobs"][0]["custom_fields"].update(hiring_priority="p9"),
            "Not an allowed option",
        ),
        (lambda r: r["jobs"][0]["custom_fields"].update(nope=1), "Unknown custom field"),
        (
            lambda r: r["locations"][1].update(is_headquarters=True),
            "only one location can be the headquarters",
        ),
        (lambda r: r["company"].update(colour="red"), "Extra inputs are not permitted"),
        (
            lambda r: r["ats"]["scheduling"]["rooms"][0].update(location="mars"),
            "room 'kodaikanal': unknown location 'mars'",
        ),
        (
            lambda r: r["ats"]["scheduling"]["rooms"].append(
                dict(r["ats"]["scheduling"]["rooms"][0])
            ),
            "duplicate room slugs: kodaikanal",
        ),
        (
            lambda r: r["ats"]["scheduling"].update(day_start="19:00"),
            "day_end must be after day_start",
        ),
        (
            lambda r: r["ats"]["scheduling"].update(work_days=[1, 8]),
            "work_days must be ISO weekdays",
        ),
        (
            lambda r: r["ats"]["scheduling"].update(timezone="Mars/Olympus"),
            "unknown timezone 'Mars/Olympus'",
        ),
    ],
)
def test_cross_reference_errors(
    tmp_path: Path, raw_content: dict[str, Any], mutate: Any, expected: str
) -> None:
    mutate(raw_content)
    with pytest.raises(ContentError) as exc:
        load_content(_write(tmp_path, raw_content))
    assert expected in str(exc.value)


def test_error_messages_name_the_file(tmp_path: Path, raw_content: dict[str, Any]) -> None:
    raw_content["locations"][0]["timezone"] = "Nowhere/Land"
    with pytest.raises(ContentError) as exc:
        load_content(_write(tmp_path, raw_content))
    assert "locations.yaml: locations.0.timezone (chennai)" in str(exc.value)


def test_unknown_top_level_key(tmp_path: Path, raw_content: dict[str, Any]) -> None:
    _write(tmp_path, raw_content)
    (tmp_path / "jobs.yaml").write_text(yaml.safe_dump({"jobz": []}))
    with pytest.raises(ContentError, match="unexpected top-level key 'jobz'"):
        load_content(tmp_path)


def test_stable_ids_are_deterministic() -> None:
    assert stable_id("job", "a") == stable_id("job", "a")
    assert stable_id("job", "a") != stable_id("location", "a")


def test_fixtures_only_include_live_jobs(content: ContentBundle) -> None:
    now = dt.datetime(2026, 12, 6, tzinfo=dt.UTC)
    slugs = [j["slug"] for j in build_fixtures(content, now)["jobs"]]
    assert "product-manager-payments" not in slugs  # draft
    assert "content-writer-destinations" not in slugs  # closed
    assert "senior-backend-engineer-itinerary-platform" in slugs


def test_fixtures_hide_private_salary(content: ContentBundle) -> None:
    jobs = {j["slug"]: j for j in build_fixtures(content)["jobs"]}
    assert jobs["product-manager-trip-planner"]["salary_min"] is None  # show: false
    assert jobs["senior-travel-consultant-europe"]["salary_min"] == 600000


def test_fixtures_are_json_and_have_no_internal_fields(content: ContentBundle) -> None:
    data = json.loads(json.dumps(build_fixtures(content)))
    job = data["jobs"][0]
    for internal in ("custom_fields", "requisition_code", "pipeline_id", "status", "headcount"):
        assert internal not in job


def test_sql_literal_escaping() -> None:
    assert sql_literal("O'Brien") == "'O''Brien'"
    assert sql_literal(None) == "null"
    assert sql_literal({"a": "b'c"}, "brand") == "'{\"a\": \"b''c\"}'::jsonb"


def test_seed_sql_is_transactional(content: ContentBundle) -> None:
    sql = build_seed_sql(content)
    assert sql.count("begin;") == 1 and sql.rstrip().endswith("commit;")


def test_cli_validate(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["validate"]) == 0
    assert capsys.readouterr().out.startswith("OK:")


def test_generated_seed_is_up_to_date() -> None:
    """CI guard: supabase/seed.sql must be regenerated when content changes."""
    assert main(["build", "--check"]) == 0
