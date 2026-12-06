# Architecture

## Principles

1. **One company, one database.** No tenant columns. Roles and RLS govern access.
2. **Configuration is data.** Pipelines, stages, fields, forms and reasons live in tables.
   They're seeded from `data/content/ats.yaml` and will be editable in the ATS settings UI.
3. **The database is the final authority.** Rules that protect data integrity (stage belongs
   to the job's pipeline, application validation, role checks) are enforced in Postgres,
   so they hold for the web app, scripts and future integrations alike.
4. **Python owns data modelling and validation.** Pydantic models mirror the schema and
   validate content before it reaches the database. Data engineering jobs (imports, exports,
   cleanup, reporting) will live in the same package.
5. **Validators agree, by test.** Field validation exists in SQL (authority), Python
   (content, imports) and TypeScript (instant UI feedback). All three run
   `shared/validation-cases.json`.

## Data flow

```
data/content/*.yaml ──ta-data validate──▶ ContentBundle (Pydantic)
        │                                      │
        │                          ta-data build
        │                     ┌────────────────┴─────────────────┐
        ▼                     ▼                                  ▼
  (source of truth)   supabase/seed.sql                apps/web/src/data/careers-fixtures.json
                      (idempotent upserts,             (same shape as careers_jobs view;
                       stable uuid5 ids)                demo mode / previews)

Visitor ─▶ Next.js (cached reads, tag "careers") ─▶ Supabase: careers_jobs view + content tables
Apply   ─▶ server action ─▶ Storage upload (resumes/applications/<uuid>/file)
                          └▶ rpc submit_application() ─▶ candidates + applications + stage event
```

## Schema overview

| Area | Tables |
| --- | --- |
| Careers content | `company_profile` (singleton), `culture_values`, `perks`, `testimonials`, `departments`, `locations` |
| Jobs | `jobs`, `job_locations` |
| ATS config | `pipelines`, `pipeline_stages`, `custom_field_definitions`, `application_forms`, `application_form_questions`, `rejection_reasons` |
| People | `profiles` (staff, linked to `auth.users`), `candidates` (unique by email) |
| Hiring | `applications` (unique per candidate × job), `application_stage_events` (written automatically by trigger) |

## Caching

The careers site uses Next.js Cache Components. Every read in `src/lib/careers/data.ts`
is `"use cache"` and tagged `careers`, with a lifetime of minutes for jobs and hours for
content. Pages prerender as static shells. When the ATS changes a job or content, it
calls `revalidateTag("careers")` so the public site updates immediately.

## Roadmap

- **ATS (next):** Supabase Auth sign-in for staff; jobs CRUD with publishing; a pipeline
  kanban per job; a candidate profile with timeline, notes and resume viewer;
  rejecting with reasons; settings UI for pipelines, fields and forms.
- **Engagement:** interview plans per stage, scheduling with Google/Microsoft calendars,
  scorecards and structured feedback, candidate emails.
- **Offer:** offer templates, an approval chain, document generation, e-signature,
  acceptance tracking.
- **Data:** CSV/legacy ATS candidate import (Pydantic-validated, with reports), funnel
  and time-in-stage reporting, cleanup of orphaned resume uploads, data-retention jobs.
