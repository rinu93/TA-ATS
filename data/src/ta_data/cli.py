"""ta-data command line.

ta-data validate                 # check data/content/*.yaml
ta-data build                    # validate + write web fixtures + supabase/seed.sql
ta-data build --check            # fail if generated files are out of date (CI)
ta-data seed --database-url ...  # apply seed directly to a Postgres database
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
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
