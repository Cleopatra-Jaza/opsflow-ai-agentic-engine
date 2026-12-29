"""CRM overview and demo-reset endpoints for the frontend left panel."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.database import AsyncSessionLocal, Customer, Order, get_db_session

router = APIRouter(prefix="/api/v1/crm", tags=["crm"])


def _seed_customers() -> list[dict[str, Any]]:
    return [
        {"id": 1001, "name": "Acme Logistics GmbH", "email": "lena.fischer@acmelogistics.example", "tier": "enterprise", "account_status": "active"},
        {"id": 1002, "name": "Nimbus Analytics Inc.", "email": "marcus.reed@nimbusanalytics.example", "tier": "growth", "account_status": "active"},
        {"id": 1003, "name": "GreenLeaf Retail Ltd", "email": "priya.shah@greenleafretail.example", "tier": "starter", "account_status": "churn_risk"},
        {"id": 1004, "name": "Helios Manufacturing SA", "email": "carlos.mendes@heliosmfg.example", "tier": "enterprise", "account_status": "active"},
        {"id": 1005, "name": "Asteria Health Partners", "email": "naomi.okafor@asteriahealth.example", "tier": "growth", "account_status": "suspended"},
    ]


def _seed_orders() -> list[dict[str, Any]]:
    return [
        {"id": 2001, "customer_id": 1001, "product_name": "Enterprise Annual Renewal (FY2026)", "amount_usd": 25000.00, "status": "delivered", "refund_eligible": False},
        {"id": 2002, "customer_id": 1001, "product_name": "Premium Support Package (Q1 Add-on)", "amount_usd": 7500.00, "status": "processing", "refund_eligible": True},
        {"id": 2003, "customer_id": 1002, "product_name": "Growth Plan Annual Subscription", "amount_usd": 12000.00, "status": "delivered", "refund_eligible": False},
        {"id": 2004, "customer_id": 1002, "product_name": "Analytics Seats Expansion (+25)", "amount_usd": 3500.00, "status": "pending", "refund_eligible": True},
        {"id": 2005, "customer_id": 1003, "product_name": "Starter Onboarding Package", "amount_usd": 800.00, "status": "cancelled", "refund_eligible": False},
        {"id": 2006, "customer_id": 1004, "product_name": "Enterprise Renewal + Integration Services", "amount_usd": 45000.00, "status": "delivered", "refund_eligible": False},
        {"id": 2007, "customer_id": 1004, "product_name": "On-Prem Connector Appliance (3 units)", "amount_usd": 15000.00, "status": "shipped", "refund_eligible": False},
        {"id": 2008, "customer_id": 1005, "product_name": "Growth Plan Renewal", "amount_usd": 9000.00, "status": "delivered", "refund_eligible": True},
    ]


@router.get("/overview")
async def crm_overview(session: AsyncSession = Depends(get_db_session)) -> dict[str, Any]:
    """Return customers and orders for the CRM database viewer."""
    customers = (await session.execute(select(Customer).order_by(Customer.id.asc()))).scalars().all()
    orders = (await session.execute(select(Order).order_by(Order.created_at.desc(), Order.id.desc()))).scalars().all()
    return {
        "customers": [
            {
                "id": c.id,
                "name": c.name,
                "email": c.email,
                "tier": c.tier,
                "account_status": c.account_status,
                "created_at": c.created_at,
            }
            for c in customers
        ],
        "orders": [
            {
                "id": o.id,
                "customer_id": o.customer_id,
                "product_name": o.product_name,
                "amount_usd": float(o.amount_usd),
                "status": o.status,
                "refund_eligible": o.refund_eligible,
                "created_at": o.created_at,
            }
            for o in orders
        ],
    }


@router.post("/reset")
async def crm_reset() -> dict[str, Any]:
    """Reset demo CRM data to a clean seeded state."""
    async with AsyncSessionLocal() as session:
        await session.execute(delete(Order))
        await session.execute(delete(Customer))
        session.add_all([Customer(**row) for row in _seed_customers()])
        await session.flush()
        session.add_all([Order(**row) for row in _seed_orders()])
        await session.commit()
    return {"status": "ok", "customers": len(_seed_customers()), "orders": len(_seed_orders())}
