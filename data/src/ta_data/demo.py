"""Demo hiring data for a fresh database, so the ATS has something to show.

Deterministic (seeded random), idempotent (removes its own rows first) and
easy to spot: every demo candidate has an @demo.example.com address and
source 'demo'. Never run it against production.
"""

from __future__ import annotations

import datetime as dt
import random
from typing import Any

import psycopg

DEMO_DOMAIN = "demo.example.com"

FIRST = [
    "Aarav", "Diya", "Kabir", "Meera", "Rohan", "Ananya", "Vikram", "Isha", "Arjun", "Sara",
    "Omar", "Leila", "Wei", "Mei", "Lucas", "Sofia", "Noah", "Amara", "Ethan", "Zara",
    "Karthik", "Priya", "Daniel", "Nadia", "Hiro", "Aisha", "Mateo", "Elena", "Samir", "Tara",
]  # fmt: skip
LAST = [
    "Sharma", "Iyer", "Nair", "Khan", "Fernandes", "Reddy", "Menon", "Haddad", "Tan", "Lim",
    "Silva", "Rossi", "Okafor", "Chen", "Patel", "Kapoor", "Das", "Mehta", "Ali", "Costa",
]  # fmt: skip
SOURCES = ["careers_site", "careers_site", "careers_site", "referral", "linkedin", "agency"]
CITIES = ["Bengaluru", "Chennai", "Mumbai", "Dubai", "Singapore", "Pune", "Delhi", "Kochi"]
NOTES = [
    "Strong communicator, answered every scenario with a customer example.",
    "Good fit for the team. Check notice period before the next round.",
    "Portfolio is solid; wants more ownership than the role offers. Discuss.",
    "Salary expectation is at the top of the band.",
    "Available to start in four weeks.",
    "Referred by someone on the team; met them at a travel meetup.",
]


def remove_demo_data(conn: psycopg.Connection[Any]) -> int:
    return conn.execute(
        "delete from public.candidates where email::text like %s", (f"%@{DEMO_DOMAIN}",)
    ).rowcount


def load_demo_data(
    conn: psycopg.Connection[Any],
    *,
    seed: int = 7,
    per_job: int = 9,
    now: dt.datetime | None = None,
) -> dict[str, int]:
    """Create demo candidates with applications spread across each open job's stages."""
    rng = random.Random(seed)
    now = now or dt.datetime.now(dt.UTC)
    remove_demo_data(conn)

    jobs = conn.execute(
        "select id, pipeline_id from public.jobs where status = 'open' order by slug"
    ).fetchall()
    reasons = [
        r[0]
        for r in conn.execute(
            "select id from public.rejection_reasons where is_active order by position"
        ).fetchall()
    ]
    counts = {"candidates": 0, "applications": 0, "notes": 0, "interviews": 0}
    used: set[str] = set()

    for job_id, pipeline_id in jobs:
        stages = conn.execute(
            """select id, category::text from public.pipeline_stages
                where pipeline_id = %s and category <> 'rejected' order by position""",
            (pipeline_id,),
        ).fetchall()
        for _ in range(per_job):
            first, last = rng.choice(FIRST), rng.choice(LAST)
            email = f"{first}.{last}".lower()
            n = 1
            while f"{email}{n}" in used:
                n += 1
            used.add(f"{email}{n}")
            email = f"{email}{'' if n == 1 else n}@{DEMO_DOMAIN}"

            applied_days_ago = rng.randint(1, 40)
            applied_at = now - dt.timedelta(days=applied_days_ago, hours=rng.randint(0, 20))
            cand_id = conn.execute(
                """insert into public.candidates
                     (first_name, last_name, email, phone, location_text, linkedin_url, source,
                      consent_given_at, created_at)
                   values (%s, %s, %s, %s, %s, %s, 'demo', %s, %s)
                   on conflict (email) do update set updated_at = now()
                   returning id""",
                (
                    first,
                    last,
                    email,
                    f"+91 98{rng.randint(10000000, 99999999)}",
                    rng.choice(CITIES),
                    f"https://www.linkedin.com/in/{first.lower()}-{last.lower()}-{rng.randint(10, 99)}",  # noqa: E501
                    applied_at,
                    applied_at,
                ),
            ).fetchone()[0]  # type: ignore[index]
            counts["candidates"] += 1

            # Later stages are rarer: weight earlier stages more (never the hired stage often).
            weights = [max(1, len(stages) - i) ** 2 for i in range(len(stages))]
            target = rng.choices(range(len(stages)), weights=weights)[0]
            app_id = conn.execute(
                """insert into public.applications
                     (candidate_id, job_id, current_stage_id, source, applied_at)
                   values (%s, %s, %s, %s, %s) returning id""",
                (cand_id, job_id, stages[0][0], rng.choice(SOURCES), applied_at),
            ).fetchone()[0]  # type: ignore[index]
            counts["applications"] += 1
            for stage_id, _cat in stages[1 : target + 1]:
                conn.execute(
                    "update public.applications set current_stage_id = %s where id = %s",
                    (stage_id, app_id),
                )
            if stages[target][1] not in ("hired", "offer") and rng.random() < 0.22 and reasons:
                conn.execute(
                    """update public.applications set status = 'rejected', rejection_reason_id = %s
                        where id = %s""",
                    (rng.choice(reasons), app_id),
                )
            if rng.random() < 0.5:
                conn.execute(
                    """insert into public.application_notes (application_id, author_id, body,
                                                             created_at)
                       values (%s, null, %s, %s)""",
                    (app_id, rng.choice(NOTES), applied_at + dt.timedelta(days=1)),
                )
                counts["notes"] += 1
            _spread_history(conn, app_id, applied_at, now)
    counts["interviews"] = _demo_interviews(conn, rng, now)
    return counts


def _spread_history(
    conn: psycopg.Connection[Any], app_id: Any, applied_at: dt.datetime, now: dt.datetime
) -> None:
    """Backdate the generated history so it reads like weeks of real activity."""
    events = conn.execute(
        """select id from public.application_stage_events
            where application_id = %s order by created_at, id""",
        (app_id,),
    ).fetchall()
    span = (now - applied_at) * 0.9
    step = span / max(1, len(events))
    last = applied_at
    for i, (event_id,) in enumerate(events):
        last = applied_at + step * i
        conn.execute(
            "update public.application_stage_events set created_at = %s where id = %s",
            (last, event_id),
        )
    conn.execute(
        """update public.applications
              set stage_entered_at = %s, last_activity_at = %s
            where id = %s""",
        (last, last, app_id),
    )


IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
SLOT_TIMES = [(10, 0), (11, 30), (14, 0), (15, 30), (17, 0)]


def _workdays(start: dt.date, count: int, step: int) -> list[dt.date]:
    days: list[dt.date] = []
    d = start
    while len(days) < count:
        if d.isoweekday() <= 5:
            days.append(d)
        d += dt.timedelta(days=step)
    return days


def _demo_interviews(conn: psycopg.Connection[Any], rng: random.Random, now: dt.datetime) -> int:
    """Book interviews for demo candidates at screening and interview stages.

    Needs staff to sit on the panels, so it does nothing until someone has been
    given a role. Every interview gets its own time slot, so the demo never
    breaks the Scheduler's rules (no clashes, no double-booked rooms).
    """
    staff = [
        r[0]
        for r in conn.execute(
            """select id from public.profiles where is_active
                 and role in ('admin', 'recruiter', 'hiring_manager', 'interviewer')
               order by role, full_name"""
        ).fetchall()
    ]
    if not staff:
        return 0
    rooms = [
        r[0]
        for r in conn.execute(
            """select r.id from public.interview_rooms r
                 join public.locations l on l.id = r.location_id
                where l.is_headquarters and r.is_active order by r.position"""
        ).fetchall()
    ]
    hq = conn.execute("select id from public.locations where is_headquarters").fetchone()
    apps = conn.execute(
        """select a.id, a.current_stage_id, coalesce(st.interview_mode, 'virtual')
             from public.applications a
             join public.candidates c on c.id = a.candidate_id
             join public.pipeline_stages st on st.id = a.current_stage_id
            where c.email::text like %s and a.status = 'active'
              and st.category in ('screening', 'interview')
            order by c.email""",
        (f"%@{DEMO_DOMAIN}",),
    ).fetchall()

    today = now.astimezone(IST).date()
    past = _workdays(today - dt.timedelta(days=1), 2, -1)
    upcoming = _workdays(today, 4, 1)
    slots = [(d, t) for d in upcoming for t in SLOT_TIMES] + [
        (d, t) for d in past for t in SLOT_TIMES[:2]
    ]
    made = 0
    for i, (app_id, stage_id, stage_mode) in enumerate(apps):
        if i % 4 == 3 or not slots:
            continue  # leave some for the scheduling queue
        day, (hh, mm) = slots.pop(0)
        start = dt.datetime(day.year, day.month, day.day, hh, mm, tzinfo=IST)
        mode = stage_mode if stage_mode in ("f2f", "virtual") else rng.choice(["f2f", "virtual"])
        if mode == "f2f" and not (rooms and hq):
            mode = "virtual"
        duration = rng.choice([45, 60, 60, 90])
        ends = start + dt.timedelta(minutes=duration)
        if i % 9 == 4:
            status, starts = "awaiting_candidate", None
        elif ends <= now:
            status, starts = ("no_show" if i % 7 == 0 else "completed"), start
        else:
            status, starts = "scheduled", start
        offered = (
            [start, start + dt.timedelta(days=1), start + dt.timedelta(days=1, hours=2)]
            if status == "awaiting_candidate"
            else []
        )
        interview_id = conn.execute(
            """insert into public.interviews
                 (application_id, stage_id, status, mode, duration_minutes, starts_at,
                  location_id, room_id, meeting_url, offered_slots, self_schedule_token,
                  self_schedule_expires_at, notes, created_by)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                       case when %s then gen_random_uuid() end,
                       case when %s then now() + interval '48 hours' end, %s, null)
               returning id""",
            (
                app_id,
                stage_id,
                status,
                mode,
                duration,
                starts,
                hq[0] if mode == "f2f" and hq else None,
                rooms[i % len(rooms)] if mode == "f2f" and starts else None,
                None if mode == "f2f" else "https://meet.example.com/tripigo-demo",
                offered,
                status == "awaiting_candidate",
                status == "awaiting_candidate",
                "Demo interview",
            ),
        ).fetchone()[0]  # type: ignore[index]
        panel = [staff[i % len(staff)]]
        if len(staff) > 1 and i % 2 == 0:
            panel.append(staff[(i + 1) % len(staff)])
        for n, person in enumerate(panel):
            conn.execute(
                """insert into public.interview_panelists (interview_id, profile_id, is_required)
                   values (%s, %s, %s)""",
                (interview_id, person, n == 0),
            )
        made += 1
    return made
