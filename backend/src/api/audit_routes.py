"""Audit/compliance export endpoints."""

from __future__ import annotations

import csv
import io
import json

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy import select

from src.core.database import AsyncSessionLocal, AuditLog
from src.core.security import get_tenant_id

router = APIRouter(prefix="/api/v1/audit", tags=["audit"])


@router.get("/export")
async def export_audit_logs(tenant_id: str = Depends(get_tenant_id)) -> StreamingResponse:
    """Export current tenant audit logs as CSV (compliance_audit_logs.csv)."""
    async with AsyncSessionLocal() as session:
        rows = (
            await session.execute(
                select(AuditLog)
                .where(AuditLog.tenant_id == tenant_id)
                .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            )
        ).scalars().all()

    buf = io.StringIO()
    writer = csv.DictWriter(
        buf,
        fieldnames=[
            "id",
            "tenant_id",
            "created_at",
            "thread_id",
            "step_name",
            "status",
            "latency_ms",
            "prompt_tokens",
            "completion_tokens",
            "estimated_cost_usd",
            "metadata_json",
        ],
    )
    writer.writeheader()
    for row in rows:
        writer.writerow(
            {
                "id": row.id,
                "tenant_id": row.tenant_id,
                "created_at": row.created_at.isoformat() if row.created_at else "",
                "thread_id": row.thread_id or "",
                "step_name": row.step_name,
                "status": row.status,
                "latency_ms": row.latency_ms,
                "prompt_tokens": row.prompt_tokens,
                "completion_tokens": row.completion_tokens,
                "estimated_cost_usd": row.estimated_cost_usd,
                "metadata_json": json.dumps(row.metadata_json or {}, ensure_ascii=False),
            }
        )

    buf.seek(0)
    headers = {
        "Content-Disposition": 'attachment; filename="compliance_audit_logs.csv"',
        "Cache-Control": "no-store",
    }
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv; charset=utf-8", headers=headers)

