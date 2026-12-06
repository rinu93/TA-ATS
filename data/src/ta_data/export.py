"""Exports from a validated ContentBundle:

* careers fixtures (JSON) - same shape as the Supabase tables / careers_jobs view, so
  the web app can run with no database (demo mode, previews, tests).
* seed SQL - idempotent upserts with stable UUIDs, used as supabase/seed.sql.
"""

from __future__ import annotations

import datetime as dt
import json
import uuid
from collections.abc import Iterable, Sequence
from decimal import Decimal
from enum import Enum
from typing import Any

from .content import ContentBundle
from .models.common import stable_id


# ---------------------------------------------------------------------------
# Row builders (shared by both exports)
# ---------------------------------------------------------------------------
def _pos(i: int) -> int:
    return (i + 1) * 10


def _dump(model: Any) -> Any:
    return model.model_dump(mode="json")


def company_row(c: ContentBundle) -> dict[str, Any]:
    p = c.company
    return {
        "id": True,
        "name": p.name,
        "legal_name": p.legal_name,
        "tagline": p.tagline,
        "about_md": p.about_md,
        "mission": p.mission,
        "website_url": p.website_url,
        "logo_url": p.logo_url,
        "hero_image_url": p.hero_image_url,
        "brand": _dump(p.brand),
        "stats": [_dump(s) for s in p.stats],
        "social_links": [_dump(s) for s in p.social_links],
        "site_config": _dump(p.site_config),
        "hiring_process": [_dump(h) for h in p.hiring_process],
        "highlights": _dump(p.highlights) if p.highlights else {},
    }


def culture_rows(c: ContentBundle) -> list[dict[str, Any]]:
    return [
        {
            "id": stable_id("culture_value", v.title),
            "title": v.title,
            "description": v.description,
            "icon": v.icon,
            "position": _pos(i),
        }
        for i, v in enumerate(c.culture_values)
    ]


def perk_rows(c: ContentBundle) -> list[dict[str, Any]]:
    return [
        {
            "id": stable_id("perk", p.title),
            "title": p.title,
            "description": p.description,
            "category": p.category,
            "icon": p.icon,
            "position": _pos(i),
        }
        for i, p in enumerate(c.perks)
    ]


def department_rows(c: ContentBundle) -> list[dict[str, Any]]:
    return [
        {
            "id": stable_id("department", d.slug),
            "slug": d.slug,
            "name": d.name,
            "description": d.description,
            "position": _pos(i),
        }
        for i, d in enumerate(c.departments)
    ]


def location_rows(c: ContentBundle) -> list[dict[str, Any]]:
    return [
        {"id": stable_id("location", loc.slug), **_dump(loc), "position": _pos(i)}
        for i, loc in enumerate(c.locations)
    ]


def testimonial_rows(c: ContentBundle) -> list[dict[str, Any]]:
    return [
        {
            "id": stable_id("testimonial", t.person_name, t.person_role),
            "person_name": t.person_name,
            "person_role": t.person_role,
            "quote": t.quote,
            "photo_url": t.photo_url,
            "location_id": stable_id("location", t.location) if t.location else None,
            "position": _pos(i),
        }
        for i, t in enumerate(c.testimonials)
    ]


def pipeline_rows(c: ContentBundle) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    pipelines, stages = [], []
    for p in c.ats.pipelines:
        pid = stable_id("pipeline", p.slug)
        pipelines.append(
            {
                "id": pid,
                "slug": p.slug,
                "name": p.name,
                "description": p.description,
                "is_default": p.is_default,
            }
        )
        for i, s in enumerate(p.stages):
            stages.append(
                {
                    "id": stable_id("pipeline_stage", p.slug, s.slug),
                    "pipeline_id": pid,
                    "slug": s.slug,
                    "name": s.name,
                    "category": s.category,
                    "position": _pos(i),
                    "color": s.color,
                    "sla_days": s.sla_days,
                    "interview_mode": s.interview_mode,
                }
            )
    return pipelines, stages


def custom_field_rows(c: ContentBundle) -> list[dict[str, Any]]:
    return [
        {
            "id": stable_id("custom_field", f.entity, f.key),
            "entity": f.entity,
            "key": f.key,
            "label": f.label,
            "field_type": f.field_type,
            "options": [_dump(o) for o in f.options],
            "is_required": f.is_required,
            "help_text": f.help_text,
            "position": _pos(i),
        }
        for i, f in enumerate(c.ats.custom_fields)
    ]


def form_rows(c: ContentBundle) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    forms, questions = [], []
    for f in c.ats.application_forms:
        fid = stable_id("application_form", f.slug)
        forms.append(
            {
                "id": fid,
                "slug": f.slug,
                "name": f.name,
                "description": f.description,
                "is_default": f.is_default,
                "standard_fields": _dump(f.standard_fields),
            }
        )
        for i, q in enumerate(f.questions):
            maps_to = None
            if q.maps_to:
                entity, key = q.maps_to.split(".", 1)
                maps_to = stable_id("custom_field", entity, key)
            questions.append(
                {
                    "id": stable_id("form_question", f.slug, q.key),
                    "form_id": fid,
                    "key": q.key,
                    "label": q.label,
                    "field_type": q.field_type,
                    "options": [_dump(o) for o in q.options],
                    "is_required": q.is_required,
                    "help_text": q.help_text,
                    "position": _pos(i),
                    "maps_to_field_id": maps_to,
                }
            )
    return forms, questions


def rejection_reason_rows(c: ContentBundle) -> list[dict[str, Any]]:
    return [
        {
            "id": stable_id("rejection_reason", r.slug),
            "slug": r.slug,
            "label": r.label,
            "rejected_by": r.rejected_by,
            "position": _pos(i),
        }
        for i, r in enumerate(c.ats.rejection_reasons)
    ]


def scheduling_settings_row(c: ContentBundle) -> dict[str, Any]:
    sc = c.ats.scheduling
    return {
        "id": True,
        "timezone": sc.timezone,
        "work_days": sc.work_days,
        "day_start": sc.day_start,
        "day_end": sc.day_end,
        "slot_step_minutes": sc.slot_step_minutes,
        "buffer_minutes": sc.buffer_minutes,
        "max_per_interviewer_per_day": sc.max_per_interviewer_per_day,
        "min_notice_hours": sc.min_notice_hours,
        "self_schedule_hold_hours": sc.self_schedule_hold_hours,
    }


def room_rows(c: ContentBundle) -> list[dict[str, Any]]:
    return [
        {
            "id": stable_id("interview_room", r.slug),
            "location_id": stable_id("location", r.location),
            "slug": r.slug,
            "name": r.name,
            "floor": r.floor,
            "seats": r.seats,
            "has_screen": r.has_screen,
            "position": _pos(i),
        }
        for i, r in enumerate(c.ats.scheduling.rooms)
    ]


def job_rows(c: ContentBundle) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    jobs, links = [], []
    for j in c.jobs:
        jid = stable_id("job", j.slug)
        s = j.salary
        jobs.append(
            {
                "id": jid,
                "slug": j.slug,
                "requisition_code": j.requisition_code,
                "title": j.title,
                "department_id": stable_id("department", j.department) if j.department else None,
                "employment_type": j.employment_type,
                "workplace_type": j.workplace_type,
                "experience_level": j.experience_level,
                "summary": j.summary,
                "description_md": j.description_md,
                "salary_min": s.min if s else None,
                "salary_max": s.max if s else None,
                "salary_currency": s.currency if s else None,
                "salary_period": s.period if s else None,
                "show_salary": bool(s and s.show),
                "status": j.status,
                "headcount": j.headcount,
                "published_at": j.published_at,
                "closes_at": j.closes_at,
                "pipeline_id": stable_id("pipeline", c.ats.pipeline(j.pipeline).slug),
                "application_form_id": (
                    stable_id("application_form", j.application_form)
                    if j.application_form
                    else None
                ),
                "custom_fields": j.custom_fields,
                "opened_at": j.opened_at,
                "expected_tat_days": j.expected_tat_days,
            }
        )
        links.extend(
            {"job_id": jid, "location_id": stable_id("location", loc)} for loc in j.locations
        )
    return jobs, links


# ---------------------------------------------------------------------------
# JSON fixtures for the web app
# ---------------------------------------------------------------------------
def _jsonable(value: Any) -> Any:
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, dt.datetime):
        return value.astimezone(dt.UTC).isoformat().replace("+00:00", "Z")
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [_jsonable(v) for v in value]
    return value


def careers_job(c: ContentBundle, j: Any) -> dict[str, Any]:
    """One row shaped exactly like the public.careers_jobs view."""
    s = j.salary if (j.salary and j.salary.show) else None
    dept = c.department(j.department)
    form = c.ats.form(j.application_form)
    _, questions = form_rows(c)
    form_id = stable_id("application_form", form.slug)
    return {
        "id": stable_id("job", j.slug),
        "slug": j.slug,
        "title": j.title,
        "summary": j.summary,
        "description_md": j.description_md,
        "employment_type": j.employment_type,
        "workplace_type": j.workplace_type,
        "experience_level": j.experience_level,
        "published_at": j.published_at,
        "closes_at": j.closes_at,
        "salary_min": s.min if s else None,
        "salary_max": s.max if s else None,
        "salary_currency": s.currency if s else None,
        "salary_period": s.period if s else None,
        "department": (
            {"id": stable_id("department", dept.slug), "slug": dept.slug, "name": dept.name}
            if dept
            else None
        ),
        "locations": [
            {
                "id": stable_id("location", loc.slug),
                "slug": loc.slug,
                "name": loc.name,
                "city": loc.city,
                "region": loc.region,
                "country": loc.country,
                "is_remote": loc.is_remote,
            }
            for loc in sorted(
                (c.location(slug) for slug in j.locations),
                key=lambda loc: ([x.slug for x in c.locations].index(loc.slug), loc.name),
            )
        ],
        "standard_fields": _dump(form.standard_fields),
        "questions": [
            {k: q[k] for k in ("key", "label", "field_type", "options", "is_required", "help_text")}
            for q in questions
            if q["form_id"] == form_id
        ],
    }


def build_fixtures(c: ContentBundle, now: dt.datetime | None = None) -> dict[str, Any]:
    now = now or dt.datetime.now(dt.UTC)
    live = sorted(
        (j for j in c.jobs if j.is_live(now)),
        key=lambda j: j.published_at or now,
        reverse=True,
    )
    return _jsonable(
        {
            "company": company_row(c),
            "culture_values": culture_rows(c),
            "perks": perk_rows(c),
            "testimonials": testimonial_rows(c),
            "departments": department_rows(c),
            "locations": location_rows(c),
            "jobs": [careers_job(c, j) for j in live],
        }
    )


def fixtures_json(c: ContentBundle, now: dt.datetime | None = None) -> str:
    return json.dumps(build_fixtures(c, now), indent=2, ensure_ascii=False) + "\n"


# ---------------------------------------------------------------------------
# Seed SQL
# ---------------------------------------------------------------------------
JSONB_COLUMNS = {
    "brand",
    "stats",
    "social_links",
    "site_config",
    "hiring_process",
    "highlights",
    "options",
    "standard_fields",
    "custom_fields",
}


def sql_literal(value: Any, column: str = "") -> str:
    if value is None:
        return "null"
    if column in JSONB_COLUMNS:
        return f"{sql_literal(json.dumps(_jsonable(value), ensure_ascii=False))}::jsonb"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int | float | Decimal):
        return repr(value) if not isinstance(value, Decimal) else str(value)
    if isinstance(value, Enum):
        return sql_literal(value.value)
    if isinstance(value, uuid.UUID):
        return f"'{value}'"
    if isinstance(value, dt.datetime):
        return f"'{_jsonable(value)}'"
    if isinstance(value, dt.time):
        return f"'{value.isoformat()}'"
    if isinstance(value, list) and all(type(v) is int for v in value):
        return "'{" + ",".join(str(v) for v in value) + "}'"
    if isinstance(value, dt.date):
        return f"'{value.isoformat()}'"
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    raise TypeError(f"cannot render {type(value).__name__} as SQL")


def upsert_sql(
    table: str,
    rows: Sequence[dict[str, Any]],
    conflict: Sequence[str] = ("id",),
) -> str:
    if not rows:
        return f"-- {table}: nothing to seed\n"
    cols = list(rows[0].keys())
    values = ",\n".join(
        "  (" + ", ".join(sql_literal(r[col], col) for col in cols) + ")" for r in rows
    )
    updates = [c for c in cols if c not in conflict]
    action = (
        "do update set\n    " + ",\n    ".join(f"{c} = excluded.{c}" for c in updates)
        if updates
        else "do nothing"
    )
    return (
        f"insert into public.{table} ({', '.join(cols)})\nvalues\n{values}\n"
        f"on conflict ({', '.join(conflict)}) {action};\n"
    )


def _id_list(ids: Iterable[Any]) -> str:
    return ", ".join(sql_literal(i) for i in ids)


def build_seed_sql(c: ContentBundle) -> str:
    pipelines, stages = pipeline_rows(c)
    forms, questions = form_rows(c)
    jobs, job_locations = job_rows(c)

    parts = [
        "-- =============================================================================\n"
        "-- GENERATED by `ta-data build` from data/content/*.yaml. Do not edit by hand.\n"
        "-- Idempotent: safe to run repeatedly (upserts on stable ids).\n"
        "-- =============================================================================\n",
        "begin;\n",
        upsert_sql("company_profile", [company_row(c)]),
        upsert_sql("culture_values", culture_rows(c)),
        upsert_sql("perks", perk_rows(c)),
        upsert_sql("departments", department_rows(c)),
        upsert_sql("locations", location_rows(c)),
        upsert_sql("testimonials", testimonial_rows(c)),
        upsert_sql("pipelines", pipelines),
        upsert_sql("pipeline_stages", stages),
        upsert_sql("custom_field_definitions", custom_field_rows(c)),
        upsert_sql("application_forms", forms),
    ]
    if forms:
        keep = [q["id"] for q in questions] or [uuid.UUID(int=0)]
        parts.append(
            "delete from public.application_form_questions\n"
            f" where form_id in ({_id_list(f['id'] for f in forms)})\n"
            f"   and id not in ({_id_list(keep)});\n"
        )
    parts += [
        upsert_sql("application_form_questions", questions),
        upsert_sql("rejection_reasons", rejection_reason_rows(c)),
        upsert_sql("jobs", jobs),
    ]
    if jobs:
        job_ids = _id_list(j["id"] for j in jobs)
        parts.append(f"delete from public.job_locations where job_id in ({job_ids});\n")
    parts += [
        upsert_sql("job_locations", job_locations, conflict=("job_id", "location_id")),
        upsert_sql("scheduling_settings", [scheduling_settings_row(c)]),
        upsert_sql("interview_rooms", room_rows(c)),
        "commit;\n",
    ]
    return "\n".join(parts)
