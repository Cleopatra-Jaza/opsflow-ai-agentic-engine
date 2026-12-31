"""Run Alembic migrations before app startup.

Handles both fresh databases and existing local databases that were bootstrapped
via init_db.sql/create_all before Alembic was introduced.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect


def _backend_root() -> Path:
    return Path(__file__).resolve().parents[1]


def _sync_url() -> str:
    # Prefer explicit sync URL; derive from async URL when needed.
    url = os.getenv("SYNC_DATABASE_URL", "").strip()
    if url:
        return url
    url = os.getenv("DATABASE_URL", "").strip()
    if url.startswith("postgresql+asyncpg://"):
        return url.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
    if url.startswith("sqlite+aiosqlite://"):
        return url.replace("sqlite+aiosqlite://", "sqlite://", 1)
    return url


def main() -> int:
    backend_root = _backend_root()
    ini_path = backend_root / "alembic.ini"
    if not ini_path.exists():
        print(f"alembic.ini not found at {ini_path}", file=sys.stderr)
        return 1

    url = _sync_url()
    if not url:
        print("DATABASE_URL/SYNC_DATABASE_URL not set; skipping migrations.", file=sys.stderr)
        return 0

    # For local sqlite dev/tests, Alembic migration contains Postgres-specific DDL.
    if url.startswith("sqlite"):
        print("SQLite detected; skipping Alembic migrations (use create_all/init_models for tests).")
        return 0

    cfg = Config(str(ini_path))
    cfg.set_main_option("script_location", str(backend_root / "alembic"))
    cfg.set_main_option("sqlalchemy.url", url)

    engine = create_engine(url, pool_pre_ping=True)
    with engine.connect() as conn:
        insp = inspect(conn)
        tables = set(insp.get_table_names())
        has_alembic = "alembic_version" in tables
        has_legacy_schema = "customers" in tables or "orders" in tables or "document_chunks" in tables

    if not has_alembic and has_legacy_schema:
        # Existing DB created before Alembic: stamp baseline, then upgrade.
        print("Legacy schema detected without alembic_version; stamping 0001_initial_opsflow.")
        command.stamp(cfg, "0001_initial_opsflow")
    command.upgrade(cfg, "head")
    print("Alembic migrations applied.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

