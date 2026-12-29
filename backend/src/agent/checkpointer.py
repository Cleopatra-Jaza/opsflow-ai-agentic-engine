"""PostgreSQL-backed LangGraph checkpointer lifecycle.

Uses AsyncPostgresSaver + psycopg_pool.AsyncConnectionPool.
"""

from __future__ import annotations

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from psycopg_pool import AsyncConnectionPool

from src.core.config import get_settings
from src.core.logging import get_logger

logger = get_logger(__name__)

_pool: AsyncConnectionPool | None = None
_checkpointer: AsyncPostgresSaver | None = None


async def init_checkpointer() -> AsyncPostgresSaver:
    """Initialize the shared Postgres checkpointer and ensure tables exist."""
    global _pool, _checkpointer
    if _checkpointer is not None:
        return _checkpointer

    settings = get_settings()
    _pool = AsyncConnectionPool(
        conninfo=settings.sync_database_url,
        min_size=1,
        max_size=5,
        kwargs={"autocommit": True, "prepare_threshold": 0},
        open=False,
    )
    await _pool.open()
    await _pool.wait()

    _checkpointer = AsyncPostgresSaver(_pool)
    await _checkpointer.setup()
    logger.info("agent.checkpointer.initialized")
    return _checkpointer


def get_checkpointer() -> AsyncPostgresSaver:
    """Return the initialized checkpointer."""
    if _checkpointer is None:
        raise RuntimeError("Checkpointer is not initialized. Call init_checkpointer() at startup.")
    return _checkpointer


def get_checkpointer_pool() -> AsyncConnectionPool:
    """Return the underlying pool (used for approval listing queries if needed)."""
    if _pool is None:
        raise RuntimeError("Checkpointer pool is not initialized.")
    return _pool


async def close_checkpointer() -> None:
    """Close checkpointer pool resources."""
    global _pool, _checkpointer
    if _pool is not None:
        await _pool.close()
    _pool = None
    _checkpointer = None
    logger.info("agent.checkpointer.closed")
