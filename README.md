# TA Suite

An end-to-end Talent Acquisition suite for a single company, set up for **Tripigo**:

| Module | Status |
| --- | --- |
| **Careers site**: About, Culture, Locations, Jobs, job pages, apply form | ✅ Milestone 1 |
| **ATS**: staff sign-in, jobs, pipeline boards, candidate profiles, notes, settings | ✅ Milestone 2 |
| **Release 1**: travel photo themes, recruiter scorecard, requisitions against Expected TAT, kick-off and hiring sign-off, F2F/virtual interviews, offer steps | ✅ |
| **Scheduler**, communication templates and workflows, dashboard builder and Recruitment Update tracker | ⏳ Next releases |
| **Engagement**: interview scheduling, interviewer feedback | ⏳ Planned |
| **Offer**: offer creation, approvals, letters, acceptance | ⏳ Planned |

## Stack

| Layer | Tech | Where |
| --- | --- | --- |
| Web (careers site and ATS) | Next.js 16 (App Router, Cache Components), TypeScript, Tailwind CSS 4 | [`apps/web`](apps/web) |
| Database, auth, file storage | Supabase (Postgres 17, RLS, Storage) | [`supabase`](supabase) |
| Data engineering, modelling, validation | Python 3.12, Pydantic 2, psycopg 3, uv | [`data`](data) |
| Hosting | Vercel (web) + Supabase (data) | — |

```
.
├── apps/web/                  Next.js app
│   ├── src/app/(careers)/     Careers site: /, /about, /culture, /locations, /jobs, /jobs/[slug]
│   ├── src/app/ats/           ATS: /ats (dashboard), jobs, pipeline boards, candidates, settings
│   ├── src/proxy.ts           Session refresh + sign-in redirect for /ats
│   ├── src/components/        careers/ (themeable template), ats/ (generic ATS UI)
│   ├── src/lib/careers/       Data access, apply server action, validation, formatting
│   ├── src/lib/ats/           Auth (data access layer), reads, server actions, job form validation
│   └── src/data/careers-fixtures.json   GENERATED demo data (ta-data build)
├── data/                      Python package `ta-data`
│   ├── content/*.yaml         Company content + ATS configuration (source of truth for seeding)
│   ├── src/ta_data/models/    Pydantic models mirroring the database
│   ├── src/ta_data/validation Field validation (mirrored in SQL and TypeScript)
│   └── tests/                 Unit + database integration tests
├── supabase/
│   ├── migrations/            Schema, RLS, careers view, application intake
│   ├── seed.sql               GENERATED from data/content (ta-data build)
│   └── tests/local_bootstrap.sql   Supabase stand-in for plain Postgres (CI/tests only)
├── shared/validation-cases.json    Test cases every validator must agree on
└── docs/architecture.md
```

## Quick start

**Careers site, no database (demo mode):**

```bash
cd apps/web
npm install
npm run dev            # http://localhost:3000
```

With no Supabase variables set, the site reads `src/data/careers-fixtures.json` and the
apply form validates for real but doesn't store anything.

**Python data layer:**

```bash
cd data
uv sync
uv run ta-data validate        # check data/content/*.yaml
uv run ta-data build           # regenerate supabase/seed.sql + web fixtures
uv run pytest                  # unit tests (DB tests skip without a database)

# Full suite incl. migrations, RLS and application intake, against any Postgres:
TA_TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres uv run pytest
```

**With Supabase (needed for the ATS):**

```bash
npx supabase start                 # local stack (Docker); or link a cloud project
npx supabase db reset              # applies migrations + supabase/seed.sql
cp apps/web/.env.example apps/web/.env.local   # fill in URL + publishable/anon key
```

**First ATS user.** Create the account in Supabase Auth (Studio → Authentication → Add
user, or the dashboard for a cloud project), then give it a role:

```bash
cd data
export DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres   # local stack
uv run ta-data grant-role --email you@company.com --role admin --name "Your Name"
uv run ta-data demo-data          # optional: 9 demo candidates per open job (never in production)
```

Sign in at `/ats/login`. Admins manage everyone else's roles in Settings → Team; new
people still need a Supabase Auth account first. Turn off public sign-ups in Supabase
Auth: an account without a profile can't see anything, but there's no reason to allow it.

| Role | Can |
| --- | --- |
| Admin | Everything: settings, team, careers content |
| Recruiter | Create, edit and publish jobs; move, reject and reopen candidates |
| Hiring manager, Interviewer, Sourcer | See jobs and candidates; add notes; approve sign-offs they're named on |
| Scheduler | As above, plus set an interview to face to face or virtual |

## Deployment

| | |
| --- | --- |
| Web | Vercel project `tripigo-talent`, root `apps/web`. Branch pushes get preview URLs; `main` is production. |
| Database | Supabase project `tripigo-talent` (Mumbai, ap-south-1). Apply new files in `supabase/migrations` in order, then `supabase/seed.sql`. |
| Env vars | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `ATS_TIMEZONE=Asia/Kolkata` |

## Customising the careers site

All company content lives in [`data/content`](data/content). It's set up for
**Tripigo** (corporate office in Chennai; teams in Bengaluru, Hyderabad, Mumbai and Pune).
The stats, about text and testimonials are starting copy: check them before launch. The careers template is themeable per customer, while the ATS and other modules
stay generic.

**Theming (`company.brand`):** `mode: light | dark` picks a neutral palette, and
`primary`, `accent`, `background`, `surface`, `text`, `muted` and `border` override it.
`heading_font` is `sans` or `serif`, and `hero_style` is `glow` or `journey` (a dotted
travel route). `ta-data validate` **rejects colour combinations that fail WCAG AA
contrast**, so a customer theme can't make the site unreadable.

| File | Controls |
| --- | --- |
| `company.yaml` | Name, tagline, about text, mission, **theme (light/dark, colours, fonts, hero style)**, stats, social links, **section order and visibility**, headings, privacy URL, EEO statement, highlights showcase (e.g. destinations), hiring-journey steps, culture values, benefits, testimonials |
| `locations.yaml` | Offices / remote, HQ, timezone, coordinates |
| `departments.yaml` | Teams used to group and filter jobs |
| `jobs.yaml` | Seed jobs (later managed in the ATS) |
| `ats.yaml` | Pipelines and stages, custom fields, application forms, rejection reasons |

Then run `uv run ta-data validate && uv run ta-data build`. The validator catches typos,
broken references (for example a job pointing at a location that doesn't exist), invalid
timezones, bad pipeline shapes and more, and names the file and item for each problem.

## How the ATS is customizable

Company-specific hiring choices are **data**, not code:

- **Pipelines**: any number, each with its own ordered stages (name, colour, SLA days).
  Every stage has a fixed *category* (`applied`, `screening`, `interview`, `assessment`,
  `offer`, `hired`, `rejected`) so reporting and automation work across pipelines.
  Jobs choose a pipeline or use the default one.
- **Custom fields** on candidates, applications and jobs, with 11 field types (text, number,
  date, boolean, single/multi select, URL, email, phone, …).
- **Application forms**: toggle standard fields (phone, location, LinkedIn, portfolio,
  resume, cover letter) as required / optional / hidden, and add custom questions.
  Answers can map directly into custom fields.
- **Rejection reasons**, split by who initiated the rejection (company or candidate).
- **Stage SLAs**: days a candidate should wait in each stage; the dashboard and board
  flag anyone waiting longer.

Admins change all of this in **ATS → Settings**. `data/content/ats.yaml` is the starting
configuration that `ta-data build` seeds into a new database.

## Requisitions and Expected TAT

Each job is a requisition with an **open date** and an **Expected TAT** (days), agreed at
the kick-off. The `requisition_tat` view works out the target close date and a status:
*on track*, *at risk* (80% of the TAT used), *delayed* (past target), *awaiting sign-off*,
or *closed on time / late*. A req with hiring sign-offs can't be opened until every
sign-off is approved; the database enforces this. Interview stages carry a face to face
or virtual mode, and the offer stage moves through discussion → details → approvals →
draft & extend.

## ATS screens

| | |
| --- | --- |
| ![Dashboard](docs/screenshots/ats-dashboard.png) | ![Pipeline board](docs/screenshots/ats-pipeline.png) |
| ![Candidate](docs/screenshots/ats-candidate.png) | ![Settings](docs/screenshots/ats-settings-forms.png) |

## Security model

- Row Level Security on every table. Roles are `admin`, `recruiter`, `hiring_manager`,
  `interviewer`, `sourcer` and `scheduler` (see `supabase/migrations/…_security_and_views.sql`).
- The public site never reads the `jobs` table. It reads the `careers_jobs` view, which
  exposes open jobs only, public columns only, and salary only when `show_salary` is set.
- Anonymous visitors can write only through `submit_application()`, which re-validates
  everything against the job's form, never overwrites an existing candidate's data, and
  only accepts resumes uploaded to the private `resumes` bucket.
- The web app uses the publishable (anon) key only. Staff act through their own Supabase
  session, so the database applies their role to every read and write.
- ATS stage changes and rejections go through `move_application`, `reject_application`
  and `reopen_application`, which enforce the workflow rules in the database.

## CI

`.github/workflows/ci.yml` runs ruff, content validation, a check that the generated seed
is up to date, the Python and database test suite (on Postgres 16), and the web app's
lint, tests and build.
