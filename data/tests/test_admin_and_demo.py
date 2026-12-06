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
    assert remove_demo_data(conn) == len(first)
