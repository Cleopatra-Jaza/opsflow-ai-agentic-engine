"""Async Redis client wrapper.

Provides:
- Semantic query/response caching (`get_cached_response`, `set_cached_response`).
- Simple sliding-window rate limiting (`check_rate_limit`).
- Shared client lifecycle helpers used by FastAPI startup/shutdown.
"""

from __future__ import annotations

import hashlib
import json
import time
from typing import Any

from redis.asyncio import ConnectionPool, Redis

from src.core.config import get_settings

_pool: ConnectionPool | None = None
_client: Redis | None = None


class RedisClient:
    """High-level async Redis wrapper for caching and rate limiting."""

    def __init__(self, client: Redis, *, default_ttl_seconds: int = 300) -> None:
        self._client = client
        self._default_ttl_seconds = default_ttl_seconds

    @property
    def raw(self) -> Redis:
        """Expose the underlying Redis client for advanced use cases."""
        return self._client

    @staticmethod
    def _cache_key(namespace: str, query: str) -> str:
        digest = hashlib.sha256(query.strip().lower().encode("utf-8")).hexdigest()
        return f"{namespace}:{digest}"

    async def get_cached_response(self, query: str, *, namespace: str = "rag:cache") -> str | None:
        """Return a cached response for a semantically keyed query, if present."""
        value = await self._client.get(self._cache_key(namespace, query))
        if value is None:
            return None
        if isinstance(value, bytes):
            return value.decode("utf-8")
        return str(value)

    async def set_cached_response(
        self,
        query: str,
        response: str,
        *,
        ttl_seconds: int | None = None,
        namespace: str = "rag:cache",
    ) -> None:
        """Cache a response for a query with a TTL."""
        ttl = ttl_seconds if ttl_seconds is not None else self._default_ttl_seconds
        await self._client.set(self._cache_key(namespace, query), response, ex=ttl)

    async def check_rate_limit(
        self,
        key: str,
        *,
        limit: int = 60,
        window_seconds: int = 60,
    ) -> tuple[bool, int]:
        """Apply a simple sliding-window rate limit.

        Returns:
            (allowed, remaining) where `remaining` is the number of requests left
            in the current window (lower bound 0).
        """
        now_ms = int(time.time() * 1000)
        window_start_ms = now_ms - (window_seconds * 1000)
        bucket_key = f"rate:{key}"

        # Pipeline ensures the ZSET mutation + count are executed atomically enough
        # for basic rate limiting in a single Redis instance.
        pipe = self._client.pipeline(transaction=True)
        pipe.zremrangebyscore(bucket_key, 0, window_start_ms)
        pipe.zadd(bucket_key, {str(now_ms): now_ms})
        pipe.zcard(bucket_key)
        pipe.expire(bucket_key, window_seconds + 1)
        results = await pipe.execute()
        count = int(results[2])

        allowed = count <= limit
        remaining = max(0, limit - count)
        if not allowed:
            # Remove the just-added request when over limit to avoid penalizing.
            await self._client.zrem(bucket_key, str(now_ms))
        return allowed, remaining

    async def ping(self) -> bool:
        """Health probe."""
        return bool(await self._client.ping())

    async def close(self) -> None:
        """Close the underlying client connection."""
        await self._client.aclose()


def get_redis_client() -> Redis:
    """Return the shared raw Redis client. Call `init_redis()` during startup first."""
    if _client is None:
        raise RuntimeError("Redis client is not initialized. Call init_redis() at startup.")
    return _client


def get_redis() -> RedisClient:
    """Return the shared RedisClient wrapper."""
    if _client is None:
        raise RuntimeError("Redis client is not initialized. Call init_redis() at startup.")
    settings = get_settings()
    ttl = getattr(settings, "redis_cache_ttl_seconds", 300)
    return RedisClient(_client, default_ttl_seconds=ttl)


async def init_redis() -> RedisClient:
    """Initialize the global Redis connection pool/client and return a wrapper."""
    global _pool, _client
    if _client is not None:
        return get_redis()

    settings = get_settings()
    _pool = ConnectionPool.from_url(
        settings.redis_url,
        decode_responses=True,
        max_connections=20,
    )
    _client = Redis(connection_pool=_pool)
    await _client.ping()
    return get_redis()


async def close_redis() -> None:
    """Close the Redis client and connection pool."""
    global _pool, _client
    if _client is not None:
        await _client.aclose()
    if _pool is not None:
        await _pool.disconnect()
    _client = None
    _pool = None


def serialize_cache_value(value: Any) -> str:
    """Serialize structured values for cache storage."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def deserialize_cache_value(value: str) -> Any:
    """Deserialize a cached JSON value."""
    return json.loads(value)
