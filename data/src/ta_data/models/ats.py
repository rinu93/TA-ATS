"""ATS configuration: pipelines, custom fields, application forms, rejection reasons.

This is what makes the ATS customizable: every company-specific choice lives here
as data, not in code."""

from __future__ import annotations

import datetime as dt
from enum import StrEnum
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import Field, field_validator, model_validator

from .common import (
    SELECT_FIELD_TYPES,
    TERMINAL_STAGE_CATEGORIES,
    FieldEntity,
    FieldKey,
    FieldType,
    HexColor,
    ShortStr,
    Slug,
    StageCategory,
    StrictModel,
)


class FieldOption(StrictModel):
    value: str = Field(min_length=1, max_length=100)
    label: ShortStr


def _check_options(field_type: FieldType, options: list[FieldOption], where: str) -> None:
    if field_type in SELECT_FIELD_TYPES:
        if not options:
            raise ValueError(f"{where}: {field_type} fields need at least one option")
        values = [o.value for o in options]
        if len(set(values)) != len(values):
            raise ValueError(f"{where}: option values must be unique")
    elif options:
        raise ValueError(f"{where}: only select fields can have options")


# ---------------------------------------------------------------------------
# Pipelines
# ---------------------------------------------------------------------------
class PipelineStage(StrictModel):
    slug: Slug
    name: ShortStr
    category: StageCategory
    color: HexColor | None = None
    sla_days: int | None = Field(default=None, gt=0, le=365)
    # How interviews at this stage usually happen: face to face, virtual, or either.
    interview_mode: Literal["f2f", "virtual", "either"] | None = None


class Pipeline(StrictModel):
    slug: Slug
    name: ShortStr
    description: str | None = None
    is_default: bool = False
    stages: list[PipelineStage] = Field(min_length=2)

    @model_validator(mode="after")
    def _stage_rules(self) -> Pipeline:
        slugs = [s.slug for s in self.stages]
        if len(set(slugs)) != len(slugs):
            raise ValueError(f"pipeline {self.slug!r}: stage slugs must be unique")
        if self.stages[0].category is not StageCategory.APPLIED:
            raise ValueError(
                f"pipeline {self.slug!r}: the first stage must be in category 'applied'"
            )
        if sum(s.category is StageCategory.APPLIED for s in self.stages) != 1:
            raise ValueError(
                f"pipeline {self.slug!r}: exactly one stage may be in category 'applied'"
            )
        if not any(s.category is StageCategory.HIRED for s in self.stages):
            raise ValueError(f"pipeline {self.slug!r}: needs a stage in category 'hired'")
        seen_terminal = False
        for stage in self.stages:
            if stage.category in TERMINAL_STAGE_CATEGORIES:
                seen_terminal = True
            elif seen_terminal:
                raise ValueError(
                    f"pipeline {self.slug!r}: stage {stage.slug!r} comes after a terminal "
                    "(hired/rejected) stage; terminal stages must be last"
                )
        return self


# ---------------------------------------------------------------------------
# Custom fields
# ---------------------------------------------------------------------------
class CustomFieldDefinition(StrictModel):
    entity: FieldEntity
    key: FieldKey
    label: ShortStr
    field_type: FieldType
    options: list[FieldOption] = Field(default_factory=list)
    is_required: bool = False
    help_text: str | None = None

    @model_validator(mode="after")
    def _options(self) -> CustomFieldDefinition:
        _check_options(self.field_type, self.options, f"custom field {self.entity}.{self.key}")
        return self

    @property
    def ref(self) -> str:
        return f"{self.entity}.{self.key}"


# ---------------------------------------------------------------------------
# Application forms
# ---------------------------------------------------------------------------
class FieldMode(StrEnum):
    REQUIRED = "required"
    OPTIONAL = "optional"
    HIDDEN = "hidden"


# Keep in sync with public.standard_field_mode() and apps/web/src/lib/careers/types.ts
STANDARD_FIELD_DEFAULTS: dict[str, FieldMode] = {
    "phone": FieldMode.OPTIONAL,
    "location": FieldMode.OPTIONAL,
    "linkedin_url": FieldMode.OPTIONAL,
    "portfolio_url": FieldMode.OPTIONAL,
    "resume": FieldMode.REQUIRED,
    "cover_letter": FieldMode.OPTIONAL,
}


class StandardFields(StrictModel):
    """First name, last name and email are always required. Everything else is configurable."""

    phone: FieldMode = STANDARD_FIELD_DEFAULTS["phone"]
    location: FieldMode = STANDARD_FIELD_DEFAULTS["location"]
    linkedin_url: FieldMode = STANDARD_FIELD_DEFAULTS["linkedin_url"]
    portfolio_url: FieldMode = STANDARD_FIELD_DEFAULTS["portfolio_url"]
    resume: FieldMode = STANDARD_FIELD_DEFAULTS["resume"]
    cover_letter: FieldMode = STANDARD_FIELD_DEFAULTS["cover_letter"]


class FormQuestion(StrictModel):
    key: FieldKey
    label: str = Field(min_length=1, max_length=300)
    field_type: FieldType
    options: list[FieldOption] = Field(default_factory=list)
    is_required: bool = False
    help_text: str | None = None
    # "candidate.<key>" or "application.<key>": also store the answer in that custom field.
    maps_to: str | None = Field(default=None, pattern=r"^(candidate|application)\.[a-z][a-z0-9_]*$")

    @model_validator(mode="after")
    def _options(self) -> FormQuestion:
        _check_options(self.field_type, self.options, f"question {self.key!r}")
        if self.field_type is FieldType.FILE:
            raise ValueError(f"question {self.key!r}: file questions are not supported yet")
        return self


class ApplicationForm(StrictModel):
    slug: Slug
    name: ShortStr
    description: str | None = None
    is_default: bool = False
    standard_fields: StandardFields = Field(default_factory=StandardFields)
    questions: list[FormQuestion] = Field(default_factory=list)

    @field_validator("questions")
    @classmethod
    def _unique_keys(cls, v: list[FormQuestion]) -> list[FormQuestion]:
        keys = [q.key for q in v]
        dupes = sorted({k for k in keys if keys.count(k) > 1})
        if dupes:
            raise ValueError(f"duplicate question keys: {', '.join(dupes)}")
        return v


class RejectionReason(StrictModel):
    slug: Slug
    label: ShortStr
    rejected_by: Literal["company", "candidate"]


# ---------------------------------------------------------------------------
# Scheduling: working hours, buffers, limits and interview rooms
# ---------------------------------------------------------------------------
class InterviewRoom(StrictModel):
    slug: Slug
    name: ShortStr
    location: Slug
    floor: str | None = Field(default=None, max_length=40)
    seats: int = Field(default=4, ge=1, le=100)
    has_screen: bool = False


class SchedulingConfig(StrictModel):
    timezone: str = "Asia/Kolkata"
    # ISO weekdays: 1 = Monday ... 7 = Sunday.
    work_days: list[int] = Field(default_factory=lambda: [1, 2, 3, 4, 5], min_length=1)
    day_start: dt.time = dt.time(10, 0)
    day_end: dt.time = dt.time(18, 0)
    slot_step_minutes: int = Field(default=30, ge=15, le=120)
    buffer_minutes: int = Field(default=15, ge=0, le=120)
    max_per_interviewer_per_day: int = Field(default=3, ge=1, le=12)
    min_notice_hours: int = Field(default=4, ge=0, le=168)
    self_schedule_hold_hours: int = Field(default=48, ge=1, le=336)
    rooms: list[InterviewRoom] = Field(default_factory=list)

    @model_validator(mode="after")
    def _checks(self) -> SchedulingConfig:
        if any(d not in range(1, 8) for d in self.work_days):
            raise ValueError("work_days must be ISO weekdays 1 (Monday) to 7 (Sunday)")
        if len(set(self.work_days)) != len(self.work_days):
            raise ValueError("work_days must not repeat")
        if self.day_end <= self.day_start:
            raise ValueError("day_end must be after day_start")
        try:
            ZoneInfo(self.timezone)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError(f"unknown timezone {self.timezone!r}") from exc
        _assert_unique([r.slug for r in self.rooms], "room slugs")
        return self


# ---------------------------------------------------------------------------
# Whole ATS configuration
# ---------------------------------------------------------------------------
def _assert_unique(items: list[str], what: str) -> None:
    dupes = sorted({i for i in items if items.count(i) > 1})
    if dupes:
        raise ValueError(f"duplicate {what}: {', '.join(dupes)}")


def _assert_one_default(flags: list[bool], what: str) -> None:
    if sum(flags) != 1:
        raise ValueError(f"exactly one {what} must have is_default: true (found {sum(flags)})")


class AtsConfig(StrictModel):
    pipelines: list[Pipeline] = Field(min_length=1)
    custom_fields: list[CustomFieldDefinition] = Field(default_factory=list)
    application_forms: list[ApplicationForm] = Field(min_length=1)
    rejection_reasons: list[RejectionReason] = Field(default_factory=list)
    scheduling: SchedulingConfig = Field(default_factory=SchedulingConfig)

    @model_validator(mode="after")
    def _cross_checks(self) -> AtsConfig:
        _assert_unique([p.slug for p in self.pipelines], "pipeline slugs")
        _assert_one_default([p.is_default for p in self.pipelines], "pipeline")
        _assert_unique([f.slug for f in self.application_forms], "application form slugs")
        _assert_one_default([f.is_default for f in self.application_forms], "application form")
        _assert_unique([f.ref for f in self.custom_fields], "custom fields")
        _assert_unique([r.slug for r in self.rejection_reasons], "rejection reason slugs")

        fields = {f.ref: f for f in self.custom_fields}
        for form in self.application_forms:
            for q in form.questions:
                if q.maps_to is None:
                    continue
                target = fields.get(q.maps_to)
                if target is None:
                    raise ValueError(
                        f"form {form.slug!r} question {q.key!r}: maps_to {q.maps_to!r} "
                        "is not a defined custom field"
                    )
                if target.field_type is not q.field_type:
                    raise ValueError(
                        f"form {form.slug!r} question {q.key!r}: type {q.field_type} does not "
                        f"match custom field {q.maps_to!r} type {target.field_type}"
                    )
                if {o.value for o in q.options} - {o.value for o in target.options}:
                    raise ValueError(
                        f"form {form.slug!r} question {q.key!r}: options must be a subset of "
                        f"custom field {q.maps_to!r} options"
                    )
        return self

    def pipeline(self, slug: str | None) -> Pipeline:
        if slug is None:
            return next(p for p in self.pipelines if p.is_default)
        return next(p for p in self.pipelines if p.slug == slug)

    def form(self, slug: str | None) -> ApplicationForm:
        if slug is None:
            return next(f for f in self.application_forms if f.is_default)
        return next(f for f in self.application_forms if f.slug == slug)

    def fields_for(self, entity: FieldEntity) -> dict[str, CustomFieldDefinition]:
        return {f.key: f for f in self.custom_fields if f.entity is entity}
