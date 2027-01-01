"""Demo authentication endpoint (issues JWT for tenant+role)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from src.core.auth import CurrentUser, create_access_token, normalize_role
from src.core.config import get_settings
from src.core.security import normalize_tenant_id

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

DEMO_CREDENTIALS: dict[str, tuple[str, str]] = {
    "admin@opsflow.ai": ("admin123", "finance_admin"),
    "agent@opsflow.ai": ("agent123", "support_agent"),
}


class DemoLoginRequest(BaseModel):
    tenant_id: str = Field(default="default-org", min_length=1, max_length=64)
    role: str = Field(default="finance_admin", min_length=1, max_length=64)
    user_id: str | None = Field(default=None, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=1, max_length=256)
    password: str = Field(..., min_length=1, max_length=256)
    tenant_id: str = Field(default="default-org", min_length=1, max_length=64)


class DemoLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: CurrentUser


@router.post("/demo-login", response_model=DemoLoginResponse)
async def demo_login(request: DemoLoginRequest) -> DemoLoginResponse:
    settings = get_settings()
    if settings.environment == "production" and not settings.allow_demo_login:
        raise HTTPException(status_code=403, detail="Demo login is disabled in production")

    tenant_id = normalize_tenant_id(request.tenant_id)
    role = normalize_role(request.role)
    user_id = (request.user_id or f"demo-{role}-{tenant_id}").strip()[:128]
    token = create_access_token(user_id=user_id, tenant_id=tenant_id, role=role)
    return DemoLoginResponse(access_token=token, user=CurrentUser(user_id=user_id, tenant_id=tenant_id, role=role))


@router.post("/login", response_model=DemoLoginResponse)
async def password_login(request: LoginRequest) -> DemoLoginResponse:
    record = DEMO_CREDENTIALS.get(request.email.strip().lower())
    if record is None or record[0] != request.password:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    role = record[1]
    tenant_id = normalize_tenant_id(request.tenant_id)
    user_id = request.email.strip().lower()
    token = create_access_token(user_id=user_id, tenant_id=tenant_id, role=normalize_role(role))
    return DemoLoginResponse(
        access_token=token,
        user=CurrentUser(user_id=user_id, tenant_id=tenant_id, role=normalize_role(role)),
    )
