"""LangGraph checkpointer lifecycle.

Prefers PostgreSQL (AsyncPostgresSaver + psycopg pool). On Windows/psycopg
incompatibility or any init failure, falls back to in-memory MemorySaver so the
API and agent remain bootable.
"""

from __future__ import annotations

import asyncio

from langgraph.checkpoint.memory import MemorySaver

from src.core.config import get_settings
from src.core.logging import get_logger

logger = get_logger(__name__)

_pool = None
_checkpointer = None


async def init_checkpointer():
    """Initialize a checkpointer, falling back to MemorySaver on failure."""
    global _pool, _checkpointer
    if _checkpointer is not None:
        return _checkpointer

    settings = get_settings()
    timeout_seconds = 15
    try:
        from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
        from psycopg_pool import AsyncConnectionPool

        _pool = AsyncConnectionPool(
            conninfo=settings.sync_database_url,
            min_size=1,
            max_size=5,
            kwargs={"autocommit": True, "prepare_threshold": 0},
            open=False,
            timeout=timeout_seconds,
        )

        await asyncio.wait_for(_pool.open(), timeout=timeout_seconds)
        await asyncio.wait_for(_pool.wait(), timeout=timeout_seconds)

        _checkpointer = AsyncPostgresSaver(_pool)
        await asyncio.wait_for(_checkpointer.setup(), timeout=timeout_seconds)
        logger.info("agent.checkpointer.initialized", backend="postgres")
        return _checkpointer
    except Exception as exc:
        logger.warning(
            "agent.checkpointer.fallback_memory",
            reason=str(exc),
            hint="Falling back to MemorySaver; checkpoints will be in-memory only.",
        )
        if _pool is not None:
            try:
                await _pool.close()
            except Exception:
                logger.warning("agent.checkpointer.close_failed_after_init_error")
        _pool = None
        _checkpointer = MemorySaver()
        return _checkpointer


def get_checkpointer():
    """Return the initialized checkpointer."""
    if _checkpointer is None:
        raise RuntimeError("Checkpointer is not initialized. Call init_checkpointer() at startup.")
    return _checkpointer


def get_checkpointer_pool():
    """Return the underlying pool (None when using MemorySaver fallback)."""
    return _pool


async def close_checkpointer() -> None:
    """Close checkpointer pool resources."""
    global _pool, _checkpointer
    if _pool is not None:
        await _pool.close()
    _pool = None
    _checkpointer = None
    logger.info("agent.checkpointer.closed")
