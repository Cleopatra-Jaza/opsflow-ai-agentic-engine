"""Retry helpers for transient Gemini/HTTP failures."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, TypeVar

from tenacity import (
    AsyncRetrying,
    Retrying,
    retry_if_exception,
    stop_after_attempt,
    wait_exponential,
)

T = TypeVar("T")


def _is_transient(exc: BaseException) -> bool:
    name = exc.__class__.__name__.lower()
    msg = str(exc).lower()
    if isinstance(exc, (TimeoutError, ConnectionError, OSError)):
        return True
    transient_names = (
        "ratelimit", "resourceexhausted", "serviceunavailable", "deadlineexceeded",
        "unavailable", "internalservererror", "toomanyrequests", "apiconnectionerror",
        "apitimeouterror", "connecttimeout", "readtimeout",
    )
    if any(n in name for n in transient_names):
        return True
    markers = (
        "429", "rate limit", "resource exhausted", "temporarily unavailable",
        "timeout", "timed out", "connection reset", "connection aborted",
        "service unavailable", "503", "502", "504", "500", "internal server error",
        "quota", "too many requests",
    )
    return any(m in msg for m in markers)


def _retrying() -> Retrying:
    return Retrying(
        reraise=True,
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=1, max=8),
        retry=retry_if_exception(_is_transient),
    )


def _async_retrying() -> AsyncRetrying:
    return AsyncRetrying(
        reraise=True,
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=1, max=8),
        retry=retry_if_exception(_is_transient),
    )


def call_with_retry(fn: Callable[..., T], *args: Any, **kwargs: Any) -> T:
    for attempt in _retrying():
        with attempt:
            return fn(*args, **kwargs)
    raise RuntimeError("retry exhausted")  # pragma: no cover


async def async_call_with_retry(fn: Callable[..., Any], *args: Any, **kwargs: Any) -> Any:
    async for attempt in _async_retrying():
        with attempt:
            return await fn(*args, **kwargs)
    raise RuntimeError("retry exhausted")  # pragma: no cover
