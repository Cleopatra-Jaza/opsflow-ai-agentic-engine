"""Role-based access control helpers for FastAPI routes."""

from __future__ import annotations

from contextvars import ContextVar
from typing import Literal

from fastapi import Depends, Header, HTTPException, status

from src.core.config import get_settings

UserRole = Literal["agent", "admin"]
ROLE_HEADER = "X-User-Role"
API_KEY_HEADER = "X-API-Key"
TENANT_HEADER = "X-Tenant-ID"
DEFAULT_TENANT_ID = "default-org"

_current_tenant_id: ContextVar[str] = ContextVar("opsflow_current_tenant_id", default=DEFAULT_TENANT_ID)

_ROLE_ALIASES: dict[str, UserRole] = {
    "agent": "agent",
    "support": "agent",
    "support_agent": "agent",
    "support agent": "agent",
    "admin": "admin",
    "finance_admin": "admin",
    "finance admin": "admin",
}


def normalize_role(value: str | None) -> UserRole:
    """Normalize a role header value to a supported role.

    Defaults to least-privilege `agent` when missing/blank.
    """
    if value is None:
        return "agent"
    cleaned = value.strip().lower().replace("-", "_")
    if not cleaned:
        return "agent"
    alias = _ROLE_ALIASES.get(cleaned) or _ROLE_ALIASES.get(cleaned.replace("_", " "))
    if alias is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid role. Allowed roles: agent, admin.",
        )
    return alias


def normalize_tenant_id(value: str | None) -> str:
    """Normalize tenant identifier from request header."""
    if value is None:
        return DEFAULT_TENANT_ID
    cleaned = value.strip()
    if not cleaned:
        return DEFAULT_TENANT_ID
    # Conservative allowlist for demo/multi-tenant routing.
    safe = "".join(ch for ch in cleaned if ch.isalnum() or ch in {"-", "_", ".", ":"})
    return safe[:64] or DEFAULT_TENANT_ID


def get_current_tenant_id() -> str:
    """Return current request tenant id (context-local)."""
    return _current_tenant_id.get()


def set_current_tenant_id(tenant_id: str) -> None:
    _current_tenant_id.set(normalize_tenant_id(tenant_id))


async def require_api_key(x_api_key: str | None = Header(default=None, alias=API_KEY_HEADER)) -> str | None:
    """Optional API-key auth.

    If OPSFLOW_API_KEY / api_key is configured, requests must provide a matching
    X-API-Key header. If not configured, auth is not enforced (local dev default).
    """
    settings = get_settings()
    expected = (settings.api_key or "").strip()
    if not expected:
        return None
    provided = (x_api_key or "").strip()
    if not provided or provided != expected:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing API key.",
        )
    return provided


async def get_tenant_id(
    _api_key: str | None = Depends(require_api_key),
    x_tenant_id: str | None = Header(default=None, alias=TENANT_HEADER),
) -> str:
    """Resolve and bind current tenant for the request."""
    tenant_id = normalize_tenant_id(x_tenant_id)
    set_current_tenant_id(tenant_id)
    return tenant_id


async def get_user_role(
    _tenant_id: str = Depends(get_tenant_id),
    x_user_role: str | None = Header(default=None, alias=ROLE_HEADER),
) -> UserRole:
    """FastAPI dependency: resolve current role from X-User-Role header."""
    return normalize_role(x_user_role)


async def require_admin(role: UserRole = Depends(get_user_role)) -> UserRole:
    """FastAPI dependency: allow only Finance Admin role."""
    if role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin role required for HITL approval actions.",
        )
    return role
