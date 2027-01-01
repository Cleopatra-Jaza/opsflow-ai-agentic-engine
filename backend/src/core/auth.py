"""JWT authentication and RBAC dependencies."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Literal

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from src.core.config import get_settings
from src.core.security import normalize_tenant_id, set_current_tenant_id

Role = Literal["support_agent", "finance_admin"]
ROLE_ALIASES: dict[str, Role] = {
    "agent": "support_agent",
    "support_agent": "support_agent",
    "support agent": "support_agent",
    "admin": "finance_admin",
    "finance_admin": "finance_admin",
    "finance admin": "finance_admin",
}

_bearer = HTTPBearer(auto_error=False)


class CurrentUser(BaseModel):
    user_id: str = Field(..., min_length=1, max_length=128)
    tenant_id: str = Field(..., min_length=1, max_length=64)
    role: Role


def normalize_role(value: str | None) -> Role:
    raw = (value or "").strip().lower().replace("-", "_")
    if not raw:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid role.")
    role = ROLE_ALIASES.get(raw) or ROLE_ALIASES.get(raw.replace("_", " "))
    if role is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid role. Allowed: support_agent, finance_admin.")
    return role


def create_access_token(*, user_id: str, tenant_id: str, role: str, expires_minutes: int | None = None) -> str:
    settings = get_settings()
    role_norm = normalize_role(role)
    tenant_norm = normalize_tenant_id(tenant_id)
    now = datetime.now(UTC)
    exp = now + timedelta(minutes=expires_minutes or settings.jwt_expire_minutes)
    payload = {
        "sub": user_id.strip() or f"demo-{role_norm}",
        "tenant_id": tenant_norm,
        "role": role_norm,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "iss": "opsflow",
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> CurrentUser:
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["exp", "sub"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expired.") from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token.") from exc

    user_id = str(payload.get("sub") or "").strip()
    tenant_id = normalize_tenant_id(str(payload.get("tenant_id") or ""))
    role = normalize_role(str(payload.get("role") or ""))
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject.")
    return CurrentUser(user_id=user_id, tenant_id=tenant_id, role=role)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> CurrentUser:
    if credentials is None or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token.")
    if credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid auth scheme.")
    user = decode_access_token(credentials.credentials)
    set_current_tenant_id(user.tenant_id)
    return user


async def require_finance_admin(current_user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if current_user.role != "finance_admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Finance admin role required.")
    return current_user
