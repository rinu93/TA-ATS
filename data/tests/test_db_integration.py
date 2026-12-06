"""Integration tests against a real Postgres with all migrations applied.

Run with:  TA_TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres uv run pytest
"""

from __future__ import annotations

import contextlib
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
    assert conn.execute("select count(*) from public.locations").fetchone() == (5,)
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
    assert "product-manager-payments" not in slugs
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
        job="chief-of-staff-founder",
    )
    conn.execute("reset role")
    pipeline = conn.execute(
        """select p.slug from applications a join pipeline_stages s on s.id = a.current_stage_id
           join pipelines p on p.id = s.pipeline_id where a.id = %s""",
        (app_id,),
    ).fetchone()
    assert pipeline == ("leadership",)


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
        job="performance-marketing-lead",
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
    screen = stable_id("pipeline_stage", "standard", "ta-screening")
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
    wrong = stable_id("pipeline_stage", "leadership", "founder-interview")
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


# ---------------------------------------------------------------------------
# ATS workflow (migration 0500): move, reject, reopen, hire, notes
# ---------------------------------------------------------------------------
def _stage(slug: str, pipeline: str = "standard") -> uuid.UUID:
    return stable_id("pipeline_stage", pipeline, slug)


def _reason(slug: str) -> uuid.UUID:
    return stable_id("rejection_reason", slug)


def _app_state(conn: psycopg.Connection[Any], app_id: uuid.UUID) -> tuple[Any, ...]:
    row = conn.execute(
        """select s.slug, a.status::text, a.rejection_reason_id
             from applications a join pipeline_stages s on s.id = a.current_stage_id
            where a.id = %s""",
        (app_id,),
    ).fetchone()
    assert row is not None
    return tuple(row)


def _new_recruiter_app(conn: psycopg.Connection[Any]) -> tuple[uuid.UUID, uuid.UUID]:
    as_anon(conn)
    app_id = submit(conn)
    conn.execute("reset role")
    return app_id, as_staff(conn, "recruiter")


def test_move_records_note_on_history(conn: psycopg.Connection[Any]) -> None:
    app_id, recruiter = _new_recruiter_app(conn)
    conn.execute(
        "select move_application(%s, %s, null, %s)",
        (app_id, _stage("ta-screening"), "  Strong destination knowledge "),
    )
    assert _app_state(conn, app_id) == ("ta-screening", "active", None)
    last = conn.execute(
        """select to_stage_id, moved_by, note, status::text from application_stage_events
            where application_id = %s order by created_at desc limit 1""",
        (app_id,),
    ).fetchone()
    assert last == (_stage("ta-screening"), recruiter, "Strong destination knowledge", "active")


def test_hired_stage_sets_status_and_moving_back_reactivates(conn: psycopg.Connection[Any]) -> None:
    app_id, _ = _new_recruiter_app(conn)
    conn.execute("select move_application(%s, %s)", (app_id, _stage("joined")))
    assert _app_state(conn, app_id) == ("joined", "hired", None)
    conn.execute("select move_application(%s, %s)", (app_id, _stage("offer")))
    assert _app_state(conn, app_id) == ("offer", "active", None)


def test_reject_needs_reason_and_keeps_stage(conn: psycopg.Connection[Any]) -> None:
    app_id, _ = _new_recruiter_app(conn)
    conn.execute("select move_application(%s, %s)", (app_id, _stage("hm-interview")))
    conn.execute("savepoint s")
    with pytest.raises(psycopg.errors.InvalidParameterValue, match="rejection reason"):
        conn.execute("select reject_application(%s, null)", (app_id,))
    conn.execute("rollback to savepoint s")
    conn.execute(
        "select reject_application(%s, %s, %s)",
        (app_id, _reason("skills-mismatch"), "Needs more supplier experience"),
    )
    assert _app_state(conn, app_id) == ("hm-interview", "rejected", _reason("skills-mismatch"))
    last = conn.execute(
        """select status::text, rejection_reason_id, note from application_stage_events
            where application_id = %s order by created_at desc limit 1""",
        (app_id,),
    ).fetchone()
    assert last == ("rejected", _reason("skills-mismatch"), "Needs more supplier experience")


def test_rejected_application_must_be_reopened_before_moving(conn: psycopg.Connection[Any]) -> None:
    app_id, _ = _new_recruiter_app(conn)
    conn.execute("select reject_application(%s, %s)", (app_id, _reason("unresponsive")))
    conn.execute("savepoint s")
    with pytest.raises(psycopg.errors.InvalidParameterValue, match="Reopen"):
        conn.execute("select move_application(%s, %s)", (app_id, _stage("offer")))
    conn.execute("rollback to savepoint s")
    conn.execute("select reopen_application(%s)", (app_id,))
    assert _app_state(conn, app_id) == ("applied", "active", None)


def test_only_recruiters_and_admins_run_workflow(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    app_id = submit(conn)
    conn.execute("reset role")
    as_staff(conn, "hiring_manager")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("select move_application(%s, %s)", (app_id, _stage("offer")))


def test_anon_cannot_call_workflow(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("select move_application(%s, %s)", (uuid.uuid4(), uuid.uuid4()))


def test_notes_are_authored_by_caller(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    app_id = submit(conn)
    conn.execute("reset role")
    interviewer = as_staff(conn, "interviewer")
    conn.execute(
        "insert into application_notes (application_id, body) values (%s, 'Great call')", (app_id,)
    )
    assert conn.execute("select author_id from application_notes").fetchone() == (interviewer,)
    conn.execute("savepoint s")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute(
            "insert into application_notes (application_id, author_id, body) values (%s, %s, 'x')",
            (app_id, uuid.uuid4()),
        )
    conn.execute("rollback to savepoint s")
    # Another interviewer can read but not delete it.
    conn.execute("reset role")
    as_staff(conn, "interviewer")
    assert conn.execute("select count(*) from application_notes").fetchone() == (1,)
    assert conn.execute("delete from application_notes").rowcount == 0


def test_admin_swaps_stage_positions(conn: psycopg.Connection[Any]) -> None:
    a, b = _stage("hm-interview"), _stage("offer")
    as_staff(conn, "admin")
    conn.execute("select swap_stage_positions(%s, %s)", (a, b))
    pos = dict(
        conn.execute(
            "select id, position from pipeline_stages where id in (%s, %s)", (a, b)
        ).fetchall()
    )
    assert pos[a] > pos[b]
    conn.execute("savepoint s")
    with pytest.raises(psycopg.errors.InvalidParameterValue):
        conn.execute(
            "select swap_stage_positions(%s, %s)", (a, _stage("founder-interview", "leadership"))
        )
    conn.execute("rollback to savepoint s")
    conn.execute("reset role")
    as_staff(conn, "recruiter")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("select swap_stage_positions(%s, %s)", (a, b))


# ---------------------------------------------------------------------------
# Requisitions: Expected TAT, sign-off, interview mode, offer steps, themes
# ---------------------------------------------------------------------------
def _job(slug: str) -> uuid.UUID:
    return stable_id("job", slug)


def _tat(conn: psycopg.Connection[Any], job_id: uuid.UUID) -> str:
    row = conn.execute(
        "select tat_status from requisition_tat where job_id = %s", (job_id,)
    ).fetchone()
    assert row is not None
    return str(row[0])


def test_staff_choose_their_own_theme(conn: psycopg.Connection[Any]) -> None:
    uid = as_staff(conn, "interviewer")
    conn.execute("update profiles set theme = 'light-ocean' where id = %s", (uid,))
    assert conn.execute("select theme from profiles where id = %s", (uid,)).fetchone() == (
        "light-ocean",
    )
    with pytest.raises(psycopg.errors.CheckViolation):
        conn.execute("update profiles set theme = 'neon' where id = %s", (uid,))


def test_new_roles_exist(conn: psycopg.Connection[Any]) -> None:
    as_staff(conn, "sourcer")
    conn.execute("reset role")
    as_staff(conn, "scheduler")
    assert conn.execute("select public.is_staff()").fetchone() == (True,)


def test_interview_mode_follows_stage_and_can_be_changed(conn: psycopg.Connection[Any]) -> None:
    app_id, _ = _new_recruiter_app(conn)
    conn.execute("select move_application(%s, %s)", (app_id, _stage("ta-screening")))
    mode = "select interview_mode, offer_step from applications where id = %s"
    assert conn.execute(mode, (app_id,)).fetchone() == ("virtual", None)
    conn.execute("select move_application(%s, %s)", (app_id, _stage("hm-interview")))
    assert conn.execute(mode, (app_id,)).fetchone() == (None, None)  # either: not decided
    conn.execute("reset role")
    as_staff(conn, "scheduler")
    conn.execute("select set_application_details(%s, 'f2f')", (app_id,))
    assert conn.execute(mode, (app_id,)).fetchone() == ("f2f", None)
    conn.execute("savepoint s")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("select set_application_details(%s, null, 'details')", (app_id,))
    conn.execute("rollback to savepoint s")
    conn.execute("reset role")
    as_staff(conn, "interviewer")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("select set_application_details(%s, 'virtual')", (app_id,))


def test_offer_steps(conn: psycopg.Connection[Any]) -> None:
    app_id, _ = _new_recruiter_app(conn)
    step = "select offer_step from applications where id = %s"
    conn.execute("savepoint s")
    with pytest.raises(psycopg.errors.InvalidParameterValue, match="offer stage"):
        conn.execute("select set_application_details(%s, null, 'details')", (app_id,))
    conn.execute("rollback to savepoint s")
    conn.execute("select move_application(%s, %s)", (app_id, _stage("offer")))
    assert conn.execute(step, (app_id,)).fetchone() == ("discussion",)
    conn.execute("select set_application_details(%s, null, 'approvals')", (app_id,))
    assert conn.execute(step, (app_id,)).fetchone() == ("approvals",)
    conn.execute("select move_application(%s, %s)", (app_id, _stage("hm-interview")))
    assert conn.execute(step, (app_id,)).fetchone() == (None,)


def test_signoff_gates_opening_a_requisition(conn: psycopg.Connection[Any]) -> None:
    job = _job("product-manager-payments")  # draft
    approver = as_staff(conn, "hiring_manager")
    conn.execute("reset role")
    as_staff(conn, "recruiter")
    (signoff,) = conn.execute(
        """insert into requisition_signoffs (job_id, label, approver_id)
           values (%s, 'Hiring manager', %s) returning id""",
        (job, approver),
    ).fetchone()  # type: ignore[misc]
    assert _tat(conn, job) == "awaiting_signoff"
    conn.execute("savepoint s")
    with pytest.raises(psycopg.errors.CheckViolation, match="sign-off"):
        conn.execute("update jobs set status = 'open' where id = %s", (job,))
    conn.execute("rollback to savepoint s")

    # Another hiring manager can't decide it; the named approver can.
    conn.execute("reset role")
    as_staff(conn, "hiring_manager")
    conn.execute("savepoint s")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("select decide_signoff(%s, true)", (signoff,))
    conn.execute("rollback to savepoint s")
    conn.execute("reset role")
    conn.execute("set local role authenticated")
    conn.execute("select set_config('request.jwt.claim.sub', %s, true)", (str(approver),))
    conn.execute("select decide_signoff(%s, true, '  Budget confirmed ')", (signoff,))
    assert conn.execute(
        "select status, comment, decided_by from requisition_signoffs where id = %s", (signoff,)
    ).fetchone() == ("approved", "Budget confirmed", approver)

    conn.execute("reset role")
    as_staff(conn, "recruiter")
    conn.execute("update jobs set status = 'open' where id = %s", (job,))
    assert _tat(conn, job) in ("on_track", "at_risk", "delayed")


def test_requisition_tat_statuses(conn: psycopg.Connection[Any]) -> None:
    job = _job("finance-analyst-fpa")
    as_staff(conn, "recruiter")
    sql = "update jobs set opened_at = current_date - %s, expected_tat_days = %s where id = %s"
    conn.execute(sql, (5, 40, job))
    assert _tat(conn, job) == "on_track"
    conn.execute(sql, (35, 40, job))
    assert _tat(conn, job) == "at_risk"
    conn.execute(sql, (45, 40, job))
    assert _tat(conn, job) == "delayed"
    assert conn.execute(
        "select days_elapsed, days_past_target from requisition_tat where job_id = %s", (job,)
    ).fetchone() == (45, 5)
    conn.execute("update jobs set expected_tat_days = null where id = %s", (job,))
    assert _tat(conn, job) == "no_target"
    conn.execute(sql, (10, 40, job))
    conn.execute("update jobs set status = 'closed' where id = %s", (job,))
    assert _tat(conn, job) == "met"
    assert _tat(conn, _job("content-writer-destinations")) == "missed"


def test_requisition_tables_are_staff_only(conn: psycopg.Connection[Any]) -> None:
    as_anon(conn)
    for sql in (
        "select count(*) from requisition_kickoffs",
        "select count(*) from requisition_signoffs",
        "select count(*) from requisition_tat",
    ):
        conn.execute("savepoint s")
        with contextlib.suppress(psycopg.errors.InsufficientPrivilege):
            assert conn.execute(sql).fetchone() == (0,)
        conn.execute("rollback to savepoint s")
    conn.execute("reset role")
    as_staff(conn, "hiring_manager")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute(
            "insert into requisition_kickoffs (job_id) values (%s)",
            (_job("finance-analyst-fpa"),),
        )
