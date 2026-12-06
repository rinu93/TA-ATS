"""Staff administration that must run with database owner rights.

The ATS never lets a signed-in user give themselves a role (see the RLS on
public.profiles), so the first admin is created here, from a trusted shell.
Accounts are created in Supabase Auth first (dashboard, invite or sign-up);
an auth user without a profile has no access to anything.
"""

from __future__ import annotations

from typing import Any

import psycopg

ROLES = ("admin", "recruiter", "hiring_manager", "interviewer", "sourcer", "scheduler")


class AdminError(Exception):
    pass


def grant_role(
    conn: psycopg.Connection[Any], email: str, role: str, full_name: str | None = None
) -> str:
    """Create or update the profile of an existing auth user. Returns 'created' or 'updated'."""
    if role not in ROLES:
        raise AdminError(f"Unknown role {role!r}; choose one of {', '.join(ROLES)}")
    row = conn.execute(
        "select id from auth.users where lower(email) = lower(%s)", (email,)
    ).fetchone()
    if row is None:
        raise AdminError(
            f"No Supabase Auth user with email {email}. Create or invite the user first."
        )
    name = full_name or email.split("@", 1)[0].replace(".", " ").title()
    result = conn.execute(
        """insert into public.profiles (id, email, full_name, role, is_active)
           values (%s, %s, %s, %s, true)
           on conflict (id) do update
             set role = excluded.role,
                 is_active = true,
                 full_name = coalesce(%s, public.profiles.full_name)
           returning (xmax = 0)""",
        (row[0], email, name, role, full_name),
    ).fetchone()
    assert result is not None
    return "created" if result[0] else "updated"


def revoke_access(conn: psycopg.Connection[Any], email: str) -> bool:
    """Deactivate a staff member. Their history stays; they lose all access."""
    return (
        conn.execute(
            "update public.profiles set is_active = false where lower(email) = lower(%s)", (email,)
        ).rowcount
        > 0
    )
