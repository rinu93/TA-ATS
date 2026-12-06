# Architecture

## Principles

1. **One company, one database.** No tenant columns. Roles and RLS govern access.
2. **Configuration is data.** Pipelines, stages, fields, forms and reasons live in tables.
   They're seeded from `data/content/ats.yaml` and admins edit them in ATS settings.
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

Staff   ─▶ proxy.ts (refresh session, redirect signed-out) ─▶ /ats pages
           └▶ lib/ats/auth.ts getStaff(): Supabase Auth user + active profile, else sign-in
           └▶ lib/ats/data.ts reads as that user (RLS), at request time, inside <Suspense>
           └▶ lib/ats/actions.ts: role check ─▶ rpc move/reject/reopen_application or table
              writes (RLS) ─▶ updateTag("careers") when the public site changes
```

## ATS

- **Auth.** Supabase Auth (email and password) with cookie sessions via `@supabase/ssr`.
  An auth account alone grants nothing: access needs an active row in `profiles`, created
  with `ta-data grant-role` (first admin) or managed by admins in Settings → Team. Users
  can't change their own role (RLS). The web app still only holds the publishable key.
- **Three layers of checks.** `proxy.ts` is the fast, optimistic redirect. Every page and
  server action calls `getStaff()` / `requireRole()`. Postgres enforces RLS and the
  workflow rules, so a bug in the UI can't bypass them.
- **Workflow (migration 0500).** `move_application`, `reject_application` and
  `reopen_application` hold the rules: only admins and recruiters change applications, a
  rejection needs an active reason, a rejected application must be reopened before it
  moves. Rejection is a *status*, so the application keeps the stage where it left the
  process (useful for funnel reports). A stage with category `hired` sets the status to
  hired. Every stage or status change is written to `application_stage_events` by
  trigger, with who did it, the reason and an optional note.
- **Notes** (`application_notes`): any staff member can add; only the author or an admin
  can delete; never edited.
- **Theme.** The ATS uses one neutral dark theme (`.ats` in `globals.css`) and ignores the
  customer's careers branding, so it stays generic across customers.

| Route | Who | What |
| --- | --- | --- |
| `/ats/login` | everyone | Sign in |
| `/ats` | staff | Counts, candidates past their stage SLA, recent activity |
| `/ats/jobs`, `/ats/jobs/new`, `/ats/jobs/[id]/edit` | staff read, admin/recruiter write | Jobs list, create, edit, open/close (publishes to the careers site at once) |
| `/ats/jobs/[id]` | staff read, admin/recruiter write | Pipeline board: drag and drop or card menu, reject with reason, reopen |
| `/ats/candidates`, `/ats/candidates/[id]` | staff | Search; profile with answers, custom fields, resume (signed URL, 10 min), history, notes |
| `/ats/settings` | staff read, admin write | Pipelines and stages (rename, colour, SLA, add, reorder, delete), custom fields, application form fields, rejection reasons, team roles |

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
calls `updateTag("careers")` so the public site updates immediately. ATS pages are
per-user and never cached on the server; they stream behind `<Suspense>` inside a
prerendered shell (navigation and layout).

## Roadmap

- **ATS, next steps:** inviting staff from the UI (needs a server-side admin key or an
  Edge Function), editing form questions in the UI, bulk actions on the board, candidate
  tags and search on custom fields, adding candidates by hand, email to candidates.
- **Engagement:** interview plans per stage, scheduling with Google/Microsoft calendars,
  scorecards and structured feedback, candidate emails.
- **Offer:** offer templates, an approval chain, document generation, e-signature,
  acceptance tracking.
- **Data:** CSV/legacy ATS candidate import (Pydantic-validated, with reports), funnel
  and time-in-stage reporting, cleanup of orphaned resume uploads, data-retention jobs.
