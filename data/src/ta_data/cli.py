"""ta-data command line.

ta-data validate                 # check data/content/*.yaml
ta-data build                    # validate + write web fixtures + supabase/seed.sql
ta-data build --check            # fail if generated files are out of date (CI)
ta-data seed --database-url ...  # apply seed directly to a Postgres database
ta-data grant-role --email a@b.co --role admin   # give an existing auth user ATS access
ta-data revoke --email a@b.co    # deactivate a staff member
ta-data demo-data [--remove]     # load (or remove) demo candidates; never in production
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from .content import DEFAULT_CONTENT_DIR, ContentBundle, ContentError, load_content
from .export import build_seed_sql, fixtures_json

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_FIXTURES = REPO_ROOT / "apps" / "web" / "src" / "data" / "careers-fixtures.json"
DEFAULT_SEED = REPO_ROOT / "supabase" / "seed.sql"


def _load(content_dir: Path) -> ContentBundle | None:
    try:
        return load_content(content_dir)
    except ContentError as exc:
        print(f"Content is invalid ({len(exc.problems)} problem(s)):", file=sys.stderr)
        print(exc, file=sys.stderr)
        return None


def cmd_validate(args: argparse.Namespace) -> int:
    content = _load(args.content)
    if content is None:
        return 1
    live = sum(1 for j in content.jobs if j.status.value == "open")
    print(
        f"OK: {len(content.locations)} locations, {len(content.departments)} departments, "
        f"{len(content.jobs)} jobs ({live} open), {len(content.ats.pipelines)} pipelines, "
        f"{len(content.ats.application_forms)} forms, "
        f"{len(content.ats.custom_fields)} custom fields"
    )
    return 0


def _write_or_check(path: Path, text: str, check: bool) -> bool:
    current = path.read_text(encoding="utf-8") if path.exists() else None
    if current == text:
        print(f"up to date: {path.relative_to(REPO_ROOT)}")
        return True
    if check:
        print(f"OUT OF DATE: {path.relative_to(REPO_ROOT)} (run `ta-data build`)", file=sys.stderr)
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    print(f"wrote: {path.relative_to(REPO_ROOT)}")
    return True


def cmd_build(args: argparse.Namespace) -> int:
    content = _load(args.content)
    if content is None:
        return 1
    ok = _write_or_check(args.seed_out, build_seed_sql(content), args.check)
    # Fixtures depend on the current time (which jobs are live), so --check skips them.
    if not args.check:
        ok = _write_or_check(args.fixtures_out, fixtures_json(content), False) and ok
    return 0 if ok else 1


def cmd_seed(args: argparse.Namespace) -> int:
    import psycopg

    url = args.database_url or os.environ.get("DATABASE_URL")
    if not url:
        print("Pass --database-url or set DATABASE_URL", file=sys.stderr)
        return 2
    content = _load(args.content)
    if content is None:
        return 1
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute(build_seed_sql(content))  # contains its own begin/commit
    print(f"Seeded {len(content.jobs)} jobs and all careers/ATS configuration.")
    return 0


def _db_url(args: argparse.Namespace) -> str | None:
    url = args.database_url or os.environ.get("DATABASE_URL")
    if not url:
        print("Pass --database-url or set DATABASE_URL", file=sys.stderr)
    return url


def cmd_grant_role(args: argparse.Namespace) -> int:
    import psycopg

    from .admin import AdminError, grant_role

    url = _db_url(args)
    if not url:
        return 2
    with psycopg.connect(url) as conn:
        try:
            outcome = grant_role(conn, args.email, args.role, args.name)
        except AdminError as exc:
            print(exc, file=sys.stderr)
            return 1
    print(f"{outcome}: {args.email} is now {args.role}")
    return 0


def cmd_revoke(args: argparse.Namespace) -> int:
    import psycopg

    from .admin import revoke_access

    url = _db_url(args)
    if not url:
        return 2
    with psycopg.connect(url) as conn:
        if not revoke_access(conn, args.email):
            print(f"No staff profile for {args.email}", file=sys.stderr)
            return 1
    print(f"deactivated: {args.email}")
    return 0


def cmd_demo_data(args: argparse.Namespace) -> int:
    import psycopg

    from .demo import load_demo_data, remove_demo_data

    url = _db_url(args)
    if not url:
        return 2
    with psycopg.connect(url) as conn:
        if args.remove:
            print(f"removed {remove_demo_data(conn)} demo candidates")
            return 0
        counts = load_demo_data(conn, per_job=args.per_job)
    print(", ".join(f"{v} {k}" for k, v in counts.items()))
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="ta-data", description=__doc__.split("\n")[0])
    parser.add_argument(
        "--content", type=Path, default=DEFAULT_CONTENT_DIR, help="content directory"
    )
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("validate", help="validate content YAML").set_defaults(func=cmd_validate)

    b = sub.add_parser("build", help="write web fixtures and supabase/seed.sql")
    b.add_argument("--fixtures-out", type=Path, default=DEFAULT_FIXTURES)
    b.add_argument("--seed-out", type=Path, default=DEFAULT_SEED)
    b.add_argument("--check", action="store_true", help="fail instead of writing if stale")
    b.set_defaults(func=cmd_build)

    s = sub.add_parser("seed", help="apply content to a Postgres database")
    s.add_argument("--database-url", help="defaults to $DATABASE_URL")
    s.set_defaults(func=cmd_seed)

    g = sub.add_parser("grant-role", help="give an existing Supabase Auth user an ATS role")
    g.add_argument("--email", required=True)
    g.add_argument(
        "--role", required=True, choices=("admin", "recruiter", "hiring_manager", "interviewer")
    )
    g.add_argument("--name", help="full name (defaults to one derived from the email)")
    g.add_argument("--database-url", help="defaults to $DATABASE_URL")
    g.set_defaults(func=cmd_grant_role)

    r = sub.add_parser("revoke", help="deactivate a staff member")
    r.add_argument("--email", required=True)
    r.add_argument("--database-url", help="defaults to $DATABASE_URL")
    r.set_defaults(func=cmd_revoke)

    d = sub.add_parser("demo-data", help="load demo candidates (never in production)")
    d.add_argument("--remove", action="store_true", help="remove demo candidates instead")
    d.add_argument("--per-job", type=int, default=9)
    d.add_argument("--database-url", help="defaults to $DATABASE_URL")
    d.set_defaults(func=cmd_demo_data)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
