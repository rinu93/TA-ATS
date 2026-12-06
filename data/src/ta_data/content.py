"""Content bundle: everything in data/content/*.yaml, validated as one unit.

Single-file rules live on the models; rules that span files (a job's department
must exist, a testimonial's location must exist, ...) live here."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml
from pydantic import Field, ValidationError, model_validator

from .models.ats import AtsConfig
from .models.common import FieldEntity, StrictModel
from .models.company import CompanyProfile, CultureValue, Department, Location, Perk, Testimonial
from .models.jobs import Job
from .validation.answers import validate_custom_fields

DEFAULT_CONTENT_DIR = Path(__file__).resolve().parents[2] / "content"

# file name -> top-level keys it may contain
CONTENT_FILES: dict[str, tuple[str, ...]] = {
    "company.yaml": ("company", "culture_values", "perks", "testimonials"),
    "locations.yaml": ("locations",),
    "departments.yaml": ("departments",),
    "jobs.yaml": ("jobs",),
    "ats.yaml": ("ats",),
}


def _dupes(items: list[str]) -> list[str]:
    return sorted({i for i in items if items.count(i) > 1})


class ContentBundle(StrictModel):
    company: CompanyProfile
    culture_values: list[CultureValue] = Field(default_factory=list)
    perks: list[Perk] = Field(default_factory=list)
    testimonials: list[Testimonial] = Field(default_factory=list)
    departments: list[Department] = Field(default_factory=list)
    locations: list[Location] = Field(min_length=1)
    jobs: list[Job] = Field(default_factory=list)
    ats: AtsConfig

    @model_validator(mode="after")
    def _references(self) -> ContentBundle:
        problems: list[str] = []

        for what, items in (
            ("department", [d.slug for d in self.departments]),
            ("location", [loc.slug for loc in self.locations]),
            ("job", [j.slug for j in self.jobs]),
            ("requisition code", [j.requisition_code for j in self.jobs if j.requisition_code]),
        ):
            if d := _dupes(items):
                problems.append(f"duplicate {what} values: {', '.join(d)}")

        if sum(loc.is_headquarters for loc in self.locations) > 1:
            problems.append("only one location can be the headquarters")

        departments = {d.slug for d in self.departments}
        locations = {loc.slug for loc in self.locations}
        pipelines = {p.slug for p in self.ats.pipelines}
        forms = {f.slug for f in self.ats.application_forms}
        job_fields = self.ats.fields_for(FieldEntity.JOB)

        for room in self.ats.scheduling.rooms:
            if room.location not in locations:
                problems.append(f"room {room.slug!r}: unknown location {room.location!r}")

        for t in self.testimonials:
            if t.location and t.location not in locations:
                problems.append(
                    f"testimonial by {t.person_name!r}: unknown location {t.location!r}"
                )

        for job in self.jobs:
            where = f"job {job.slug!r}"
            if job.department and job.department not in departments:
                problems.append(f"{where}: unknown department {job.department!r}")
            for loc in job.locations:
                if loc not in locations:
                    problems.append(f"{where}: unknown location {loc!r}")
            if job.pipeline and job.pipeline not in pipelines:
                problems.append(f"{where}: unknown pipeline {job.pipeline!r}")
            if job.application_form and job.application_form not in forms:
                problems.append(f"{where}: unknown application form {job.application_form!r}")
            for err in validate_custom_fields(
                job.custom_fields, job_fields, enforce_required=job.status.value == "open"
            ):
                problems.append(f"{where}: custom field {err.field!r}: {err.message}")

        if problems:
            raise ValueError("; ".join(problems))
        return self

    # Convenience lookups -------------------------------------------------------
    def department(self, slug: str | None) -> Department | None:
        return next((d for d in self.departments if d.slug == slug), None)

    def location(self, slug: str) -> Location:
        return next(loc for loc in self.locations if loc.slug == slug)


@dataclass
class ContentError(Exception):
    """Human-readable content problems, one per line."""

    problems: list[str]

    def __str__(self) -> str:
        return "\n".join(f"  - {p}" for p in self.problems)


def _format_validation_error(exc: ValidationError, raw: dict[str, Any]) -> list[str]:
    out: list[str] = []
    for err in exc.errors():
        loc = list(err["loc"])
        # Point at the file the top-level key came from.
        src = next((f for f, keys in CONTENT_FILES.items() if loc and loc[0] in keys), "content")
        path = ".".join(str(p) for p in loc)
        # Show the slug of list items to make errors findable in YAML.
        hint = ""
        if len(loc) >= 2 and isinstance(loc[1], int):
            item = raw.get(str(loc[0]), [])
            if isinstance(item, list) and loc[1] < len(item) and isinstance(item[loc[1]], dict):
                ident = item[loc[1]].get("slug") or item[loc[1]].get("title")
                if ident:
                    hint = f" ({ident})"
        msg = err["msg"].removeprefix("Value error, ")
        out.append(f"{src}: {path}{hint}: {msg}" if path else f"{src}: {msg}")
    return out


def load_raw(content_dir: Path = DEFAULT_CONTENT_DIR) -> dict[str, Any]:
    raw: dict[str, Any] = {}
    problems: list[str] = []
    for name, allowed in CONTENT_FILES.items():
        path = content_dir / name
        if not path.exists():
            problems.append(f"{name}: file is missing")
            continue
        try:
            data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        except yaml.YAMLError as exc:
            problems.append(f"{name}: invalid YAML: {exc}")
            continue
        if not isinstance(data, dict):
            problems.append(f"{name}: top level must be a mapping")
            continue
        for key, value in data.items():
            if key not in allowed:
                problems.append(f"{name}: unexpected top-level key {key!r} (allowed: {allowed})")
            else:
                raw[key] = value
    if problems:
        raise ContentError(problems)
    return raw


def load_content(content_dir: Path = DEFAULT_CONTENT_DIR) -> ContentBundle:
    """Load and validate all content. Raises ContentError listing every problem."""
    raw = load_raw(content_dir)
    try:
        return ContentBundle.model_validate(raw)
    except ValidationError as exc:
        raise ContentError(_format_validation_error(exc, raw)) from exc
