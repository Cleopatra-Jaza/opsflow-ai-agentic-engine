"""Per-tenant FinOps budget helpers."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.models import AuditLog, TenantBudget

DEFAULT_MONTHLY_BUDGET_USD = 10.0


def month_start_utc(now: datetime | None = None) -> datetime:
    dt = now or datetime.now(timezone.utc)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)


@dataclass
class TenantBudgetStatus:
    tenant_id: str
    monthly_budget_usd: float
    month_to_date_spend_usd: float
    remaining_usd: float
    exceeded: bool


async def get_or_create_budget(session: AsyncSession, tenant_id: str) -> TenantBudget:
    row = await session.get(TenantBudget, tenant_id)
    if row is None:
        row = TenantBudget(tenant_id=tenant_id, monthly_budget_usd=DEFAULT_MONTHLY_BUDGET_USD)
        session.add(row)
        await session.flush()
    return row


async def get_monthly_spend_usd(session: AsyncSession, tenant_id: str, *, now: datetime | None = None) -> float:
    start = month_start_utc(now)
    stmt = select(func.coalesce(func.sum(AuditLog.estimated_cost_usd), 0.0)).where(
        AuditLog.tenant_id == tenant_id,
        AuditLog.created_at >= start,
    )
    result = await session.execute(stmt)
    value = result.scalar_one() or 0.0
    return float(value)


async def get_tenant_budget_status(session: AsyncSession, tenant_id: str, *, now: datetime | None = None) -> TenantBudgetStatus:
    budget = await get_or_create_budget(session, tenant_id)
    spend = await get_monthly_spend_usd(session, tenant_id, now=now)
    limit = float(budget.monthly_budget_usd)
    remaining = round(limit - spend, 6)
    return TenantBudgetStatus(
        tenant_id=tenant_id,
        monthly_budget_usd=round(limit, 6),
        month_to_date_spend_usd=round(spend, 6),
        remaining_usd=remaining,
        exceeded=spend > limit,
    )


async def set_tenant_budget_limit(session: AsyncSession, tenant_id: str, monthly_budget_usd: float) -> TenantBudgetStatus:
    row = await get_or_create_budget(session, tenant_id)
    row.monthly_budget_usd = float(monthly_budget_usd)
    await session.flush()
    return await get_tenant_budget_status(session, tenant_id)
