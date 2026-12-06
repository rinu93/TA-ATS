from __future__ import annotations

import copy
import os
import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from ta_data.content import DEFAULT_CONTENT_DIR, ContentBundle, load_content, load_raw

REPO_ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS_DIR = REPO_ROOT / "supabase" / "migrations"
BOOTSTRAP_SQL = REPO_ROOT / "supabase" / "tests" / "local_bootstrap.sql"


@pytest.fixture(scope="session")
def content() -> ContentBundle:
    return load_content(DEFAULT_CONTENT_DIR)


@pytest.fixture
def raw_content() -> dict[str, Any]:
    """A deep copy of the sample content as plain dicts, safe to mutate."""
    return copy.deepcopy(load_raw(DEFAULT_CONTENT_DIR))


@pytest.fixture(scope="session")
def db_url() -> Iterator[str]:
    """A fresh database with bootstrap + all migrations + seed applied.

    Requires TA_TEST_DATABASE_URL pointing at a server where the user may
    CREATE DATABASE, e.g. postgresql://postgres:postgres@localhost:5432/postgres
    """
    base = os.environ.get("TA_TEST_DATABASE_URL")
    if not base:
        pytest.skip("TA_TEST_DATABASE_URL not set")
    import psycopg
    from psycopg.conninfo import conninfo_to_dict, make_conninfo

    from ta_data.export import build_seed_sql

    name = f"ta_test_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(base, autocommit=True) as admin:
        admin.execute(f'create database "{name}"')
    url = make_conninfo(**{**conninfo_to_dict(base), "dbname": name})
    try:
        with psycopg.connect(url, autocommit=True) as conn:
            conn.execute(BOOTSTRAP_SQL.read_text())
            for migration in sorted(MIGRATIONS_DIR.glob("*.sql")):
                conn.execute(migration.read_text())
            conn.execute(build_seed_sql(load_content(DEFAULT_CONTENT_DIR)))
        yield url
    finally:
        with psycopg.connect(base, autocommit=True) as admin:
            admin.execute(f'drop database if exists "{name}" with (force)')
