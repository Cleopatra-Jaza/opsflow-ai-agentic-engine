"""LangChain tools for CRM lookups and gated workflow actions."""

from __future__ import annotations

import json
from typing import Any

from langchain_core.tools import tool
from sqlalchemy import select

from src.core.database import AsyncSessionLocal, Customer, Order
from src.core.logging import get_logger
from src.rag.hybrid_search import hybrid_retrieve
from src.rag.reranker import rerank_chunks

logger = get_logger(__name__)


def _json(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, default=str)


@tool("lookup_customer_and_orders")
async def lookup_customer_and_orders(customer_identifier: str) -> str:
    """Look up a customer (by email or name) and return the customer with all orders.

    Args:
        customer_identifier: Customer email address or full/partial name.
    """
    ident = (customer_identifier or "").strip()
    if not ident:
        return _json({"error": "customer_identifier is required"})

    async with AsyncSessionLocal() as session:
        stmt = (
            select(Customer)
            .where((Customer.email == ident) | (Customer.name.ilike(f"%{ident}%")))
            .order_by(Customer.id.asc())
        )
        result = await session.execute(stmt)
        customers = result.scalars().unique().all()
        if not customers:
            return _json({"found": False, "customer_identifier": ident, "customers": []})

        payload: list[dict[str, Any]] = []
        for customer in customers[:5]:
            orders_result = await session.execute(
                select(Order).where(Order.customer_id == customer.id).order_by(Order.created_at.desc())
            )
            orders = orders_result.scalars().all()
            payload.append(
                {
                    "id": customer.id,
                    "name": customer.name,
                    "email": customer.email,
                    "tier": customer.tier,
                    "account_status": customer.account_status,
                    "created_at": customer.created_at,
                    "orders": [
                        {
                            "id": o.id,
                            "product_name": o.product_name,
                            "amount_usd": float(o.amount_usd),
                            "status": o.status,
                            "refund_eligible": bool(o.refund_eligible),
                            "created_at": o.created_at,
                        }
                        for o in orders
                    ],
                }
            )

    logger.info("tool.lookup_customer_and_orders", identifier=ident, matches=len(payload))
    return _json({"found": True, "customer_identifier": ident, "customers": payload})


@tool("search_company_policy")
async def search_company_policy(query: str) -> str:
    """Search company policy documents and return top excerpts with citations.

    Args:
        query: Natural language policy question.
    """
    q = (query or "").strip()
    if not q:
        return _json({"error": "query is required"})

    async with AsyncSessionLocal() as session:
        candidates = await hybrid_retrieve(session=session, query=q, top_k=12)
        ranked = rerank_chunks(query=q, chunks=candidates, top_n=4)

    # Defensive fallback: never return empty when hybrid candidates exist.
    if not ranked and candidates:
        ranked = candidates[:4]

    excerpts = [
        {
            "citation": chunk.citation,
            "page_number": chunk.page_number,
            "section_header": chunk.section_header,
            "filename": chunk.filename,
            "content": chunk.content,
            "scores": {
                "vector_score": chunk.vector_score,
                "bm25_score": chunk.bm25_score,
                "rrf_score": chunk.rrf_score,
                "rerank_score": chunk.rerank_score,
            },
        }
        for chunk in ranked
    ]
    logger.info("tool.search_company_policy", query_length=len(q), results=len(excerpts))
    return _json({"query": q, "results": excerpts, "result_count": len(excerpts)})


@tool("issue_customer_refund")
async def issue_customer_refund(order_id: int, amount_usd: float, reason: str) -> str:
    """Issue a refund for an order (SENSITIVE: requires human approval before execution).

    Args:
        order_id: Order primary key.
        amount_usd: Refund amount in USD.
        reason: Business reason for the refund.
    """
    if amount_usd <= 0:
        return _json({"error": "amount_usd must be greater than 0"})

    async with AsyncSessionLocal() as session:
        order = await session.get(Order, order_id)
        if order is None:
            return _json({"error": "order_not_found", "order_id": order_id})

        previous_status = order.status
        if order.status == "refunded":
            return _json(
                {
                    "status": "already_refunded",
                    "order_id": order.id,
                    "amount_usd": float(amount_usd),
                    "reason": reason,
                }
            )

        order.status = "refunded"
        await session.commit()

    receipt = {
        "status": "refund_issued",
        "order_id": order_id,
        "previous_status": previous_status,
        "new_status": "refunded",
        "amount_usd": float(amount_usd),
        "reason": reason,
        "receipt_id": f"RFND-{order_id}-{int(order_id) * 1000}",
    }
    logger.warning("tool.issue_customer_refund.executed", **receipt)
    return _json(receipt)


@tool("send_customer_email")
async def send_customer_email(customer_email: str, subject: str, body: str) -> str:
    """Send an official customer email (SENSITIVE: requires human approval before execution).

    Args:
        customer_email: Recipient email address.
        subject: Email subject.
        body: Email body.
    """
    email = (customer_email or "").strip()
    if not email or "@" not in email:
        return _json({"error": "valid customer_email is required"})
    if not subject.strip() or not body.strip():
        return _json({"error": "subject and body are required"})

    # Simulation: in production this would call the transactional email provider.
    delivery = {
        "status": "sent",
        "provider": "simulated",
        "to": email,
        "subject": subject.strip(),
        "body_preview": body.strip()[:240],
        "message_id": f"sim-{abs(hash((email, subject.strip(), body.strip()))) % 10**10}",
    }
    logger.warning("tool.send_customer_email.executed", to=email, subject=subject.strip())
    return _json(delivery)


SAFE_TOOLS = [lookup_customer_and_orders, search_company_policy]
SENSITIVE_TOOLS = [issue_customer_refund, send_customer_email]
ALL_TOOLS = SAFE_TOOLS + SENSITIVE_TOOLS
SENSITIVE_TOOL_NAMES = {t.name for t in SENSITIVE_TOOLS}
