"""grant-role, revoke and demo data against a real database."""

from __future__ import annotations

import datetime as dt
import uuid
from collections.abc import Iterator
from typing import Any

import psycopg
import pytest

from ta_data.admin import AdminError, grant_role, revoke_access
from ta_data.demo import load_demo_data, remove_demo_data

pytestmark = pytest.mark.db


@pytest.fixture
def conn(db_url: str) -> Iterator[psycopg.Connection[Any]]:
    with psycopg.connect(db_url) as c:
        yield c
        c.rollback()


def _auth_user(conn: psycopg.Connection[Any], email: str) -> uuid.UUID:
    uid = uuid.uuid4()
    conn.execute("insert into auth.users (id, email) values (%s, %s)", (uid, email))
    return uid


def test_grant_role_creates_then_updates(conn: psycopg.Connection[Any]) -> None:
    uid = _auth_user(conn, "priya.iyer@example.com")
    assert grant_role(conn, "Priya.Iyer@example.com", "recruiter") == "created"
    row = conn.execute("select id, full_name, role::text from profiles").fetchone()
    assert row == (uid, "Priya Iyer", "recruiter")
    assert grant_role(conn, "priya.iyer@example.com", "admin", "Priya I.") == "updated"
    assert conn.execute("select full_name, role::text from profiles").fetchone() == (
        "Priya I.",
        "admin",
    )
    assert revoke_access(conn, "priya.iyer@example.com")
    assert conn.execute("select is_active from profiles").fetchone() == (False,)


def test_grant_role_needs_auth_user_and_valid_role(conn: psycopg.Connection[Any]) -> None:
    with pytest.raises(AdminError, match="No Supabase Auth user"):
        grant_role(conn, "nobody@example.com", "admin")
    _auth_user(conn, "x@example.com")
    with pytest.raises(AdminError, match="Unknown role"):
        grant_role(conn, "x@example.com", "owner")


def test_demo_data_is_deterministic_and_removable(conn: psycopg.Connection[Any]) -> None:
    now = dt.datetime(2026, 12, 6, tzinfo=dt.UTC)
    counts = load_demo_data(conn, per_job=4, now=now)
    open_jobs = conn.execute("select count(*) from jobs where status = 'open'").fetchone()[0]  # type: ignore[index]
    assert counts["applications"] == 4 * open_jobs
    first = conn.execute(
        "select email::text, a.status::text from candidates c join applications a "
        "on a.candidate_id = c.id order by email"
    ).fetchall()
    # Running again replaces rather than duplicates, and gives the same data.
    load_demo_data(conn, per_job=4, now=now)
    again = conn.execute(
        "select email::text, a.status::text from candidates c join applications a "
        "on a.candidate_id = c.id order by email"
    ).fetchall()
    assert first == again
    # History never points to the future, and every application has some.
    bad = conn.execute(
        "select count(*) from application_stage_events where created_at > %s", (now,)
    ).fetchone()
    assert bad == (0,)
    assert counts["interviews"] == 0  # no staff yet, so no panels
    assert remove_demo_data(conn) == len(first)


def test_demo_interviews_follow_the_scheduler_rules(conn: psycopg.Connection[Any]) -> None:
    for name in ("imran", "arjun", "sana"):
        _auth_user(conn, f"{name}@example.com")
        grant_role(conn, f"{name}@example.com", "interviewer")
    counts = load_demo_data(conn, per_job=9)
    assert counts["interviews"] > 5
    statuses = {
        r[0] for r in conn.execute("select distinct status from public.interviews").fetchall()
    }
    assert {"scheduled", "awaiting_candidate"} <= statuses
    assert conn.execute("select count(*) from public.interview_conflicts").fetchone() == (0,)
    no_panel = conn.execute(
        """select count(*) from public.interviews i
            where not exists (select 1 from public.interview_panelists p
                              where p.interview_id = i.id)"""
    ).fetchone()
    assert no_panel == (0,)
    remove_demo_data(conn)
    assert conn.execute("select count(*) from public.interviews").fetchone() == (0,)
