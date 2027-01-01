"""Tenant FinOps/budget endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.auth import CurrentUser, get_current_user
from src.core.budget import get_tenant_budget_status, set_tenant_budget_limit
from src.core.database import get_db_session

router = APIRouter(prefix="/api/v1/tenants", tags=["tenants"])


class BudgetUpdateRequest(BaseModel):
    monthly_budget_usd: float = Field(..., ge=0, le=100000)


class BudgetStatusResponse(BaseModel):
    tenant_id: str
    monthly_budget_usd: float
    month_to_date_spend_usd: float
    remaining_usd: float
    exceeded: bool


@router.get("/budget", response_model=BudgetStatusResponse)
async def get_budget(
    session: AsyncSession = Depends(get_db_session),
    current_user: CurrentUser = Depends(get_current_user),
) -> BudgetStatusResponse:
    status = await get_tenant_budget_status(session, current_user.tenant_id)
    return BudgetStatusResponse(**status.__dict__)


@router.post("/budget", response_model=BudgetStatusResponse)
async def update_budget(
    request: BudgetUpdateRequest,
    session: AsyncSession = Depends(get_db_session),
    current_user: CurrentUser = Depends(get_current_user),
) -> BudgetStatusResponse:
    status = await set_tenant_budget_limit(session, current_user.tenant_id, request.monthly_budget_usd)
    return BudgetStatusResponse(**status.__dict__)
