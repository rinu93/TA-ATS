# TA Suite: notes for coding agents

Read `README.md` and `docs/architecture.md` first.

- **Web** (`apps/web`): Next.js 16 with Cache Components. APIs differ from older versions,
  so read `apps/web/AGENTS.md` and the docs in `apps/web/node_modules/next/dist/docs/`
  before writing Next.js code. Data reads go in `"use cache"` functions; request-time data
  (`params`, `searchParams`) is read inside `<Suspense>`.
- **ATS** (`apps/web/src/app/ats`, `src/lib/ats`): pages read per-user data at request
  time, so wrap data components in `<Suspense>`; never `"use cache"` ATS reads. Every
  server action starts with `getStaff()` or `requireRole()`; workflow rules live in SQL
  (migration 0500), not only in TypeScript.
- **Python** (`data`): run commands with `uv run` from `data/`. `ruff check`,
  `ruff format` and `pytest` must pass.
- **Content changes** (`data/content/*.yaml`): run `uv run ta-data build` and commit the
  regenerated `supabase/seed.sql` and `apps/web/src/data/careers-fixtures.json`.
- **Schema changes**: add a new file in `supabase/migrations/` (never edit an applied one),
  update the Pydantic models and TS types, and extend `data/tests/test_db_integration.py`.
- **Field validation** exists in three places (SQL `validate_answer`, Python
  `validation/answers.py`, TS `lib/careers/validation.ts`). Change all three together and
  add cases to `shared/validation-cases.json`.
- Full DB tests: `TA_TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres uv run pytest`
