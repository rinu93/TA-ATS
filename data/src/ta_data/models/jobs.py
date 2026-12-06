"""Job postings."""

from __future__ import annotations

import datetime as dt
from typing import Any

from pydantic import Field, model_validator

from .common import (
    EmploymentType,
    ExperienceLevel,
    JobStatus,
    SalaryPeriod,
    ShortStr,
    Slug,
    StrictModel,
    WorkplaceType,
)


class Salary(StrictModel):
    min: float | None = Field(default=None, ge=0)
    max: float | None = Field(default=None, ge=0)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    period: SalaryPeriod = SalaryPeriod.YEAR
    # Pay transparency: show on the careers site?
    show: bool = False

    @model_validator(mode="after")
    def _range(self) -> Salary:
        if self.min is None and self.max is None:
            raise ValueError("salary needs min and/or max")
        if self.min is not None and self.max is not None and self.max < self.min:
            raise ValueError("salary max must be >= min")
        if self.show and self.min is None:
            raise ValueError("a salary shown publicly needs a min")
        return self


class Job(StrictModel):
    slug: Slug
    requisition_code: str | None = Field(default=None, pattern=r"^[A-Z0-9][A-Z0-9-]{1,30}$")
    title: ShortStr
    department: Slug | None = None
    locations: list[Slug] = Field(min_length=1)
    employment_type: EmploymentType = EmploymentType.FULL_TIME
    workplace_type: WorkplaceType = WorkplaceType.ONSITE
    experience_level: ExperienceLevel | None = None
    summary: str | None = Field(default=None, max_length=400)
    description_md: str = ""
    salary: Salary | None = None
    status: JobStatus = JobStatus.DRAFT
    headcount: int = Field(default=1, gt=0)
    published_at: dt.datetime | None = None
    closes_at: dt.datetime | None = None
    pipeline: Slug | None = None
    # Requisition: the day it opened and the agreed Expected TAT (days to close).
    opened_at: dt.date | None = None
    expected_tat_days: int | None = Field(default=None, gt=0, le=365)
    application_form: Slug | None = None
    custom_fields: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _rules(self) -> Job:
        if len(set(self.locations)) != len(self.locations):
            raise ValueError("locations must not repeat")
        for name in ("published_at", "closes_at"):
            value = getattr(self, name)
            if value is not None and value.tzinfo is None:
                raise ValueError(f"{name} must include a timezone, e.g. 2026-12-01T09:00:00Z")
        if self.published_at and self.closes_at and self.closes_at <= self.published_at:
            raise ValueError("closes_at must be after published_at")
        if self.status is JobStatus.OPEN:
            if len(self.description_md.strip()) < 50:
                raise ValueError("open jobs need a description of at least 50 characters")
            if self.published_at is None:
                raise ValueError("open jobs need published_at")
        return self

    def is_live(self, now: dt.datetime) -> bool:
        """Visible on the careers site at `now` (same rule as the careers_jobs view)."""
        return (
            self.status is JobStatus.OPEN
            and self.published_at is not None
            and self.published_at <= now
            and (self.closes_at is None or self.closes_at > now)
        )
