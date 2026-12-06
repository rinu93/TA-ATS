"""Integration tests against a real Postgres with all migrations applied.

Run with:  TA_TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres uv run pytest
"""

from __future__ import annotations

import datetime as dt
import uuid
from collections.abc import Iterator
from typing import Any

import psycopg
import pytest
from psycopg.types.json import Jsonb

from ta_data.content import ContentBundle
from ta_data.export import build_fixtures
from ta_data.models.common import FieldType, stable_id

from .test_answers import CASES, OPTS

pytestmark = pytest.mark.db


@pytest.fixture
def conn(db_url: str) -> Iterator[psycopg.Connection[Any]]:
    """Each test runs in a transaction that is rolled back."""
    with psycopg.connect(db_url) as c:
        yield c
        c.rollback()


def as_anon(conn: psycopg.Connection[Any]) -> None:
    conn.execute("set local role anon")
    conn.execute("select set_config('request.jwt.claim.sub', '', true)")


def as_staff(conn: psycopg.Connection[Any], role: str) -> uuid.UUID:
    uid = uuid.uuid4()
    conn.execute("insert into auth.users (id, email) values (%s, %s)", (uid, f"{uid}@x.test"))
    conn.execute(
        "insert into public.profiles (id, email, full_name, role) values (%s, %s, %s, %s)",
        (uid, f"{uid}@x.test", f"Test {role}", role),
    )
    conn.execute("set local role authenticated")
    conn.execute("select set_config('request.jwt.claim.sub', %s, true)", (str(uid),))
    return uid


def submit(conn: psycopg.Connection[Any], **overrides: Any) -> uuid.UUID:
    args: dict[str, Any] = {
        "job": "senior-travel-consultant-europe",
        "candidate": {
            "first_name": "Ada",
            "last_name": "Lovelace",
            "email": "ada@example.com",
            "location": "London",
        },
        "answers": {
            "work_authorization": "authorized",
            "notice_period_days": 30,
            "heard_about_us": "referral",
            "referrer_name": "Grace",
        },
        "cover": None,
        "resume": f"applications/{uuid.uuid4()}/cv.pdf",
        "consent": True,
    }
    args.update(overrides)
    row = conn.execute(
        "select public.submit_application(%s, %s, %s, %s, %s, 'careers_site', %s)",
        (
            args["job"],
            Jsonb(args["candidate"]),
            Jsonb(args["answers"]),
            args["cover"],
            args["resume"],
            args["consent"],
        ),
    ).fetchone()
    assert row is not None
    return row[0]


# ---------------------------------------------------------------------------
# Python <-> SQL parity
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(("ftype", "value", "required", "expect_error"), CASES)
def test_validate_answer_parity(
    conn: psycopg.Connection[Any], ftype: FieldType, value: Any, required: bool, expect_error: bool
) -> None:
    opts = Jsonb([o.model_dump() for o in OPTS])
    row = conn.execute(
        "select public.validate_answer(%s::public.field_type, %s, %s, %s)",
        (ftype.value, opts, required, None if value is None else Jsonb(value)),
    ).fetchone()
    assert row is not None
    assert (row[0] is not None) == expect_error, row[0]


def _normalize(job: dict[str, Any]) -> dict[str, Any]:
    out = dict(job)
    for k in ("published_at", "closes_at"):
        if out[k]:
            out[k] = dt.datetime.fromisoformat(out[k])
    for k in ("salary_min", "salary_max"):
        if out[k] is not None:
            out[k] = float(out[k])
    return out


def test_fixtures_match_careers_view(conn: psycopg.Connection[Any], content: ContentBundle) -> None:
    """The web app's offline fixtures must have exactly the view's shape and data."""
    as_anon(conn)
    rows = conn.execute(
        "select to_jsonb(cj) from public.careers_jobs cj order by published_at desc"
    ).fetchall()
    from_db = [_normalize(r[0]) for r in rows]
    from_fixtures = [_normalize(j) for j in build_fixtures(content)["jobs"]]
    assert from_db == from_fixtures


# ---------------------------------------------------------------------------
# Public (anon) access
# ---------------------------------------------------------------------------
def test_anon_reads_content_but_not_internal_tables(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    assert conn.execute("select count(*) from public.locations").fetchone() == (4,)
    assert conn.execute("select count(*) from public.careers_jobs").fetchone()[0] > 0  # type: ignore[index]
    # RLS: no anon policy on jobs/candidates -> zero rows, never an internal column leak.
    assert conn.execute("select count(*) from public.jobs").fetchone() == (0,)
    assert conn.execute("select count(*) from public.candidates").fetchone() == (0,)
    assert conn.execute("select count(*) from public.pipelines").fetchone() == (0,)


def test_public_view_is_select_only(conn: psycopg.Connection[Any]) -> None:
    for role in ("anon", "authenticated"):
        privileges = {
            p: conn.execute(
                "select has_table_privilege(%s, 'public.careers_jobs', %s)", (role, p)
            ).fetchone()[0]  # type: ignore[index]
            for p in ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE")
        }
        assert privileges == {
            "SELECT": True,
            "INSERT": False,
            "UPDATE": False,
            "DELETE": False,
            "TRUNCATE": False,
        }, role


def test_anon_cannot_write_content(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    assert conn.execute("update public.company_profile set name = 'x'").rowcount == 0
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("insert into public.departments (slug, name) values ('x', 'X')")


def test_anon_cannot_insert_candidates_directly(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute(
            "insert into public.candidates (first_name, last_name, email) values ('a','b','c@d.ef')"
        )


def test_draft_and_closed_jobs_are_hidden(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    slugs = {r[0] for r in conn.execute("select slug from public.careers_jobs").fetchall()}
    assert "head-of-supply-partnerships" not in slugs
    assert "content-writer-destinations" not in slugs


# ---------------------------------------------------------------------------
# submit_application
# ---------------------------------------------------------------------------
def test_submit_application_happy_path(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    app_id = submit(conn)
    conn.execute("reset role")

    app = conn.execute(
        """select s.slug, a.status, a.answers, a.custom_fields, c.custom_fields, c.email
             from applications a
             join pipeline_stages s on s.id = a.current_stage_id
             join candidates c on c.id = a.candidate_id
            where a.id = %s""",
        (app_id,),
    ).fetchone()
    assert app is not None
    stage, status, answers, app_custom, cand_custom, email = app
    assert (stage, status, email) == ("applied", "active", "ada@example.com")
    assert answers["notice_period_days"] == 30
    assert app_custom == {"heard_about_us": "referral", "referrer_name": "Grace"}
    assert cand_custom == {"work_authorization": "authorized", "notice_period_days": 30}

    events = conn.execute(
        "select count(*) from application_stage_events where application_id = %s", (app_id,)
    ).fetchone()
    assert events == (1,)


def test_submit_uses_job_pipeline(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    app_id = submit(
        conn,
        job="backend-engineer-itinerary-platform",
        answers={"work_authorization": "authorized", "proudest_work": "Built a pipeline."},
    )
    conn.execute("reset role")
    pipeline = conn.execute(
        """select p.slug from applications a join pipeline_stages s on s.id = a.current_stage_id
           join pipelines p on p.id = s.pipeline_id where a.id = %s""",
        (app_id,),
    ).fetchone()
    assert pipeline == ("engineering",)


def test_duplicate_application_rejected(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    submit(conn)
    with pytest.raises(psycopg.errors.UniqueViolation, match="already applied"):
        submit(
            conn,
            candidate={
                "first_name": "Ada",
                "last_name": "L",
                "email": "ADA@example.com",
                "location": "London",
            },
        )


def test_existing_candidate_data_is_not_overwritten(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    submit(
        conn,
        candidate={
            "first_name": "Ada",
            "last_name": "Lovelace",
            "email": "ada@example.com",
            "location": "London",
            "phone": "+44 20 7946 0000",
        },
    )
    submit(
        conn,
        job="performance-marketing-manager",
        candidate={
            "first_name": "Mallory",
            "last_name": "Evil",
            "email": "ada@example.com",
            "location": "Elsewhere",
            "phone": "+44 999 999",
        },
    )
    conn.execute("reset role")
    row = conn.execute(
        "select first_name, phone, location_text from candidates where email = 'ada@example.com'"
    ).fetchone()
    assert row == ("Ada", "+44 20 7946 0000", "London")


def test_validation_errors_are_reported_together(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    with pytest.raises(psycopg.errors.InvalidParameterValue) as exc:
        submit(
            conn,
            candidate={"first_name": "", "last_name": "X", "email": "nope"},
            answers={"heard_about_us": "tiktok", "made_up": "x"},
            resume=None,
            consent=False,
        )
    detail = exc.value.diag.message_detail or ""
    for field in (
        "consent",
        "first_name",
        "email",
        "location",
        "resume",
        "work_authorization",
        "heard_about_us",
        "made_up",
    ):
        assert f'"field": "{field}"' in detail, field


def test_hidden_standard_fields_are_dropped(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    # The standard form hides portfolio_url; it must not be stored.
    submit(
        conn,
        candidate={
            "first_name": "A",
            "last_name": "B",
            "email": "ab@example.com",
            "location": "Paris",
            "portfolio_url": "https://x.example",
        },
    )
    conn.execute("reset role")
    row = conn.execute("select portfolio_url from candidates where email = 'ab@example.com'")
    assert row.fetchone() == (None,)


def test_bad_resume_path_rejected(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    with pytest.raises(psycopg.errors.InvalidParameterValue):
        submit(conn, resume="../../etc/passwd")


def test_closed_job_rejected(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    with pytest.raises(psycopg.errors.NoDataFound, match="not open"):
        submit(conn, job="content-writer-destinations")


# ---------------------------------------------------------------------------
# Staff access
# ---------------------------------------------------------------------------
def test_interviewer_reads_but_cannot_modify(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    submit(conn)
    conn.execute("reset role")
    as_staff(conn, "interviewer")
    assert conn.execute("select count(*) from candidates").fetchone() == (1,)
    assert conn.execute("select count(*) from jobs").fetchone()[0] >= 9  # type: ignore[index]
    updated = conn.execute("update candidates set first_name = 'Hacked'").rowcount
    assert updated == 0


def test_recruiter_moves_stage_and_history_is_recorded(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    app_id = submit(conn)
    conn.execute("reset role")
    recruiter = as_staff(conn, "recruiter")
    screen = stable_id("pipeline_stage", "standard", "recruiter-screen")
    conn.execute("update applications set current_stage_id = %s where id = %s", (screen, app_id))
    events = conn.execute(
        """select to_stage_id, moved_by from application_stage_events
            where application_id = %s order by created_at, id""",
        (app_id,),
    ).fetchall()
    assert events[-1] == (screen, recruiter)


def test_stage_must_belong_to_job_pipeline(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    app_id = submit(conn)  # standard pipeline
    conn.execute("reset role")
    wrong = stable_id("pipeline_stage", "engineering", "exercise")
    with pytest.raises(psycopg.errors.CheckViolation):
        conn.execute("update applications set current_stage_id = %s where id = %s", (wrong, app_id))


def test_users_cannot_promote_themselves(conn: psycopg.Connection[Any]) -> None:
    uid = as_staff(conn, "interviewer")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("update profiles set role = 'admin' where id = %s", (uid,))


def test_only_admins_edit_site_content(conn: psycopg.Connection[Any]) -> None:
    as_staff(conn, "recruiter")
    assert conn.execute("update company_profile set tagline = 'x'").rowcount == 0
    conn.execute("reset role")
    as_staff(conn, "admin")
    assert conn.execute("update company_profile set tagline = 'x'").rowcount == 1
