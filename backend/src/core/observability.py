"""Observability utilities for agent/tool execution.

Provides:
- Execution latency measurement (milliseconds).
- Gemini token/cost calculation for supported models.
- Audit log persistence into the `audit_logs` table.
"""

from __future__ import annotations

import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from functools import wraps
from typing import Any, ParamSpec, TypeVar

from sqlalchemy.ext.asyncio import AsyncSession

from src.core.database import AuditLog

P = ParamSpec("P")
R = TypeVar("R")

# USD pricing per 1M tokens (Google AI pricing; free tier may apply in AI Studio).
# gemini-3.5-flash-lite:        input $0.10 / 1M tokens, output $0.40 / 1M tokens (approx; verify for account)
# models/gemini-embedding-001:  $0.15 / 1M tokens (approx; often free-tier eligible in AI Studio)
# models/text-embedding-004:    $0.00 on Google AI Studio free tier (tracked as $0 here; legacy/compat).
MODEL_PRICING_USD_PER_1M: dict[str, dict[str, float]] = {
    "gemini-3.5-flash-lite": {"input": 0.10, "output": 0.40},
    "models/gemini-embedding-001": {"input": 0.15, "output": 0.0},
    "gemini-embedding-001": {"input": 0.15, "output": 0.0},
    "models/text-embedding-004": {"input": 0.0, "output": 0.0},
    "text-embedding-004": {"input": 0.0, "output": 0.0},
}


def _normalize_model_name(model: str) -> str:
    """Normalize provider/model identifiers for pricing lookup."""
    name = (model or "").strip()
    if name.startswith("models/"):
        # Keep full name for explicit matches, but also allow base-name fallback.
        return name
    return name


def calculate_token_cost_usd(
    model: str,
    *,
    prompt_tokens: int = 0,
    completion_tokens: int = 0,
) -> float:
    """Calculate estimated USD cost for a model invocation.

    Unknown models return 0.0 to avoid silently applying incorrect pricing.
    Token counts are still recorded by the caller.
    """
    normalized = _normalize_model_name(model)
    pricing = MODEL_PRICING_USD_PER_1M.get(normalized)
    if pricing is None and normalized.startswith("models/"):
        pricing = MODEL_PRICING_USD_PER_1M.get(normalized.removeprefix("models/"))
    if pricing is None:
        return 0.0
    input_cost = (max(prompt_tokens, 0) / 1_000_000) * pricing.get("input", 0.0)
    output_cost = (max(completion_tokens, 0) / 1_000_000) * pricing.get("output", 0.0)
    return round(input_cost + output_cost, 10)


class Timer:
    """Wall-clock timer for measuring execution latency in milliseconds."""

    def __init__(self) -> None:
        self._start: float | None = None
        self.elapsed_ms: int = 0

    def start(self) -> Timer:
        self._start = time.perf_counter()
        return self

    def stop(self) -> int:
        if self._start is None:
            return self.elapsed_ms
        self.elapsed_ms = int((time.perf_counter() - self._start) * 1000)
        return self.elapsed_ms

    def __enter__(self) -> Timer:
        return self.start()

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.stop()

    async def __aenter__(self) -> Timer:
        return self.start()

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.stop()


@asynccontextmanager
async def measure_latency() -> AsyncIterator[Timer]:
    """Async context manager yielding a Timer with populated `elapsed_ms` on exit."""
    timer = Timer().start()
    try:
        yield timer
    finally:
        timer.stop()


def timed(func: Callable[P, Awaitable[R]]) -> Callable[P, Awaitable[tuple[R, int]]]:
    """Decorator that measures async function latency.

    Returns:
        A wrapper that returns `(result, latency_ms)`.
    """

    @wraps(func)
    async def wrapper(*args: P.args, **kwargs: P.kwargs) -> tuple[R, int]:
        timer = Timer().start()
        try:
            result = await func(*args, **kwargs)
            return result, timer.stop()
        except Exception:
            timer.stop()
            raise

    return wrapper


@dataclass(slots=True)
class AuditRecord:
    """Input payload for an audit log entry."""

    thread_id: str | None
    step_name: str
    latency_ms: int
    prompt_tokens: int = 0
    completion_tokens: int = 0
    estimated_cost_usd: float = 0.0
    status: str = "ok"
    metadata_json: dict[str, Any] | None = None


class Observability:
    """Persists execution metrics and cost data to the audit log table."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def record_audit_log(self, record: AuditRecord) -> AuditLog:
        """Insert an audit log row and flush it to the current transaction."""
        row = AuditLog(
            thread_id=record.thread_id,
            step_name=record.step_name,
            latency_ms=max(0, int(record.latency_ms)),
            prompt_tokens=max(0, int(record.prompt_tokens)),
            completion_tokens=max(0, int(record.completion_tokens)),
            estimated_cost_usd=float(record.estimated_cost_usd),
            status=record.status,
            metadata_json=record.metadata_json,
        )
        self._session.add(row)
        await self._session.flush()
        return row

    async def track_step(
        self,
        *,
        thread_id: str | None,
        step_name: str,
        fn: Callable[[], Awaitable[R]],
        model: str | None = None,
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        metadata: dict[str, Any] | None = None,
    ) -> R:
        """Run an async step, measure latency/cost, and persist an audit record.

        The audit record is written on both success and failure. Exceptions are
        re-raised after the audit row is added to the session.
        """
        timer = Timer().start()
        status = "ok"
        try:
            return await fn()
        except Exception:
            status = "error"
            raise
        finally:
            timer.stop()
            cost = calculate_token_cost_usd(
                model or "",
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
            )
            await self.record_audit_log(
                AuditRecord(
                    thread_id=thread_id,
                    step_name=step_name,
                    latency_ms=timer.elapsed_ms,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    estimated_cost_usd=cost,
                    status=status,
                    metadata_json=metadata,
                )
            )
