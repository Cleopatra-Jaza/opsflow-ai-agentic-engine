"""Pytest configuration for backend tests."""

from __future__ import annotations

import os

import pytest


@pytest.fixture(scope="session", autouse=True)
def _test_env() -> None:
    """Ensure tests run in a deterministic environment."""
    os.environ.setdefault("ENVIRONMENT", "test")
    os.environ.setdefault("LOG_LEVEL", "WARNING")
    os.environ.setdefault("GOOGLE_API_KEY", "test-key")
    os.environ.setdefault(
        "DATABASE_URL",
        "sqlite+aiosqlite:///:memory:",
    )
    os.environ.setdefault("SYNC_DATABASE_URL", "sqlite:///:memory:")
    os.environ.setdefault("REDIS_URL", "redis://localhost:6379/15")
