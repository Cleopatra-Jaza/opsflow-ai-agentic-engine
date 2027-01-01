"""Audit/compliance export endpoints."""

from __future__ import annotations

import csv
import io
import json
from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy import select

from src.core.auth import CurrentUser, get_current_user
from src.core.database import AsyncSessionLocal, AuditLog

router = APIRouter(prefix="/api/v1/audit", tags=["audit"])


@router.get("/export")
async def export_audit_logs(current_user: CurrentUser = Depends(get_current_user)) -> StreamingResponse:
    """Export current tenant audit logs as CSV (compliance_audit_logs.csv)."""
    tenant_id = current_user.tenant_id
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


@router.get("/export/pdf")
async def export_audit_logs_pdf(current_user: CurrentUser = Depends(get_current_user)) -> StreamingResponse:
    """Generate a formatted PDF compliance audit report for the current tenant."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    tenant_id = current_user.tenant_id
    async with AsyncSessionLocal() as session:
        rows = (
            await session.execute(
                select(AuditLog)
                .where(AuditLog.tenant_id == tenant_id)
                .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            )
        ).scalars().all()

    total_spend = sum(float(r.estimated_cost_usd or 0.0) for r in rows)
    total_tokens = sum(int(r.prompt_tokens or 0) + int(r.completion_tokens or 0) for r in rows)
    pii_events = sum(1 for r in rows if (r.step_name or "") == "security.pii_redaction")
    pii_status = "Active — pre-LLM redaction enforced" + (
        f" ({pii_events} redaction events recorded)" if pii_events else " (no redaction events in this period)"
    )
    generated_at = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=36,
        rightMargin=36,
        topMargin=36,
        bottomMargin=36,
        title=f"OpsFlow Compliance Audit Report - {tenant_id}",
        author="OpsFlow AI",
    )
    styles = getSampleStyleSheet()
    title_style = styles["Title"]
    title_style.textColor = colors.HexColor("#0f766e")
    heading_style = styles["Heading2"]
    body_style = styles["BodyText"]
    small_style = styles["BodyText"]

    story = []
    story.append(Paragraph("OpsFlow AI — Compliance Audit Report", title_style))
    story.append(Spacer(1, 4))
    story.append(Paragraph(f"Tenant: <b>{tenant_id}</b>", body_style))
    story.append(Spacer(1, 10))

    meta_data = [
        ["Tenant ID", tenant_id],
        ["Generated At", generated_at],
        ["Total Spend (USD)", f"${total_spend:,.4f}"],
        ["Total Tokens", f"{total_tokens:,}"],
        ["PII Redaction Status", pii_status],
        ["Audit Events", str(len(rows))],
    ]
    meta_table = Table(meta_data, colWidths=[150, 360])
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#ecfdf5")),
                ("TEXTCOLOR", (0, 0), (0, -1), colors.HexColor("#065f46")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#d1d5db")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(meta_table)
    story.append(Spacer(1, 16))
    story.append(Paragraph("Audit Log Events", heading_style))

    if not rows:
        story.append(Paragraph("No audit events recorded for this tenant.", body_style))
    else:
        table_data = [["Time", "Step", "Latency (ms)", "Tokens", "Cost (USD)", "Status"]]
        for r in rows[:100]:
            tokens = int(r.prompt_tokens or 0) + int(r.completion_tokens or 0)
            table_data.append(
                [
                    (r.created_at.isoformat() if r.created_at else ""),
                    str(r.step_name or ""),
                    f"{int(r.latency_ms or 0):,}",
                    f"{tokens:,}",
                    f"${float(r.estimated_cost_usd or 0):.4f}",
                    str(r.status or ""),
                ]
            )
        event_table = Table(table_data, repeatRows=1, colWidths=[90, 140, 55, 45, 55, 55])
        event_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#fef3c7")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#78350f")),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 6.5),
                    ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#e5e7eb")),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f9fafb")]),
                ]
            )
        )
        story.append(event_table)
        if len(rows) > 100:
            story.append(Spacer(1, 6))
            story.append(
                Paragraph(
                    f"Showing the most recent 100 of {len(rows)} events. Export CSV for the full log.",
                    small_style,
                )
            )

    doc.build(story)
    pdf_bytes = buf.getvalue()
    buf.close()

    headers = {
        "Content-Disposition": 'attachment; filename="compliance_audit_report.pdf"',
        "Cache-Control": "no-store",
    }
    return StreamingResponse(iter([pdf_bytes]), media_type="application/pdf", headers=headers)


def _pdf_safe(value: object, max_len: int = 160) -> str:
    """Make text safe for FPDF core fonts (latin-1) and trim to a max length."""
    text = "" if value is None else str(value)
    text = text.encode("latin-1", "replace").decode("latin-1")
    return text[:max_len]


async def _fetch_tenant_audit_rows(tenant_id: str) -> list[AuditLog]:
    async with AsyncSessionLocal() as session:
        return list(
            (
                await session.execute(
                    select(AuditLog)
                    .where(AuditLog.tenant_id == tenant_id)
                    .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
                )
            )
            .scalars()
            .all()
        )


@router.get("/export/compliance-pdf")
async def export_compliance_pdf(current_user: CurrentUser = Depends(get_current_user)) -> StreamingResponse:
    """Generate a client-facing Executive Compliance & Governance Summary PDF."""
    from fpdf import FPDF

    tenant_id = current_user.tenant_id
    rows = await _fetch_tenant_audit_rows(tenant_id)

    total_spend = sum(float(r.estimated_cost_usd or 0.0) for r in rows)
    total_tokens = sum(int(r.prompt_tokens or 0) + int(r.completion_tokens or 0) for r in rows)
    pii_events = sum(1 for r in rows if (r.step_name or "") == "security.pii_redaction")
    hitl_rows = [r for r in rows if "approval" in (r.step_name or "").lower()]
    hitl_paused = sum(1 for r in hitl_rows if (r.status or "").lower() == "paused")
    generated_at = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")

    pdf = FPDF(format="A4")
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    pdf.set_font("Helvetica", "B", 16)
    pdf.set_text_color(15, 118, 110)
    pdf.cell(0, 10, "Executive Compliance & Governance Summary")
    pdf.ln(11)

    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(30, 30, 30)
    pdf.cell(0, 6, _pdf_safe(f"Tenant ID: {tenant_id}"))
    pdf.ln(6)
    pdf.cell(0, 6, _pdf_safe(f"Generated At: {generated_at}"))
    pdf.ln(10)

    # Summary metric rows
    pdf.set_font("Helvetica", "B", 10)
    pdf.set_text_color(236, 72, 153)
    pdf.cell(0, 6, "Governance Snapshot")
    pdf.ln(8)

    pii_status = "Active - PII redaction shield enforced before LLM processing"
    if pii_events:
        pii_status = f"Active - {pii_events} redaction event(s) recorded"
    else:
        pii_status = "Active - no redaction events recorded for this tenant"

    hitl_summary = (
        f"{len(hitl_rows)} approval event(s), {hitl_paused} paused for Finance Admin approval"
        if hitl_rows
        else "0 approval events recorded (no paused sensitive actions)"
    )

    metrics = [
        ("PII Redaction Shield", pii_status),
        ("HITL Approval Summary", hitl_summary),
        ("Total AI Spend (USD)", f"${total_spend:,.4f}"),
        ("Total Tokens", f"{total_tokens:,}"),
        ("Total Audit Events", str(len(rows))),
    ]

    pdf.set_font("Helvetica", "", 9)
    for label, value in metrics:
        pdf.set_font("Helvetica", "B", 9)
        pdf.set_text_color(6, 95, 70)
        pdf.set_fill_color(236, 253, 245)
        pdf.cell(60, 7, _pdf_safe(label), border=1, fill=True)
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(30, 30, 30)
        pdf.cell(0, 7, _pdf_safe(value, 220), border=1)
        pdf.ln(7)

    pdf.ln(6)
    pdf.set_font("Helvetica", "B", 10)
    pdf.set_text_color(236, 72, 153)
    pdf.cell(0, 6, "Compliance Attestation")
    pdf.ln(8)
    pdf.set_font("Helvetica", "", 9)
    pdf.set_text_color(30, 30, 30)
    attestation = (
        "This report is generated from tenant-scoped execution traces. "
        "All sensitive actions (including refunds over $500 and outbound customer emails) are paused for "
        "Finance Admin approval before execution. PII is redacted before LLM processing. "
        "Tenant isolation is enforced exclusively through verified JWT claims. "
        "Audit records are exportable for GDPR/SOC2 evidence and compliance review."
    )
    pdf.multi_cell(0, 5, _pdf_safe(attestation, 600))
    pdf.ln(4)
    pdf.set_font("Helvetica", "I", 8)
    pdf.set_text_color(120, 120, 120)
    pdf.cell(0, 5, "Generated by OpsFlow AI Agentic Engine - Confidential")

    pdf_bytes = bytes(pdf.output())
    headers = {
        "Content-Disposition": 'attachment; filename="opsflow-compliance-report.pdf"',
        "Cache-Control": "no-store",
    }
    return StreamingResponse(iter([pdf_bytes]), media_type="application/pdf", headers=headers)


@router.get("/export/audit-pdf")
async def export_audit_pdf(current_user: CurrentUser = Depends(get_current_user)) -> StreamingResponse:
    """Generate a detailed Execution Trace & Audit Log PDF."""
    from fpdf import FPDF

    tenant_id = current_user.tenant_id
    rows = await _fetch_tenant_audit_rows(tenant_id)
    generated_at = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")
    total_spend = sum(float(r.estimated_cost_usd or 0.0) for r in rows)

    pdf = FPDF(format="A4", orientation="L")
    pdf.set_auto_page_break(auto=True, margin=12)
    pdf.add_page()

    pdf.set_font("Helvetica", "B", 16)
    pdf.set_text_color(15, 118, 110)
    pdf.cell(0, 9, "Execution Trace & Audit Log Report")
    pdf.ln(10)

    pdf.set_font("Helvetica", "", 9)
    pdf.set_text_color(30, 30, 30)
    pdf.cell(0, 5, _pdf_safe(f"Tenant ID: {tenant_id}   |   Generated: {generated_at}   |   Events: {len(rows)}   |   Total Spend: ${total_spend:,.4f}"))
    pdf.ln(8)

    col_widths = [46, 76, 24, 26, 28, 24]
    headers_row = ["Timestamp", "Step", "Latency (ms)", "Tokens", "Cost (USD)", "Status"]

    pdf.set_font("Helvetica", "B", 8)
    pdf.set_text_color(120, 53, 15)
    pdf.set_fill_color(254, 243, 199)
    for i, h in enumerate(headers_row):
        pdf.cell(col_widths[i], 6, h, border=1, fill=True)
    pdf.ln(6)

    if not rows:
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(30, 30, 30)
        pdf.cell(0, 8, "No audit events recorded for this tenant.", border=1)
    else:
        pdf.set_font("Helvetica", "", 7)
        pdf.set_text_color(30, 30, 30)
        for idx, r in enumerate(rows):
            tokens = int(r.prompt_tokens or 0) + int(r.completion_tokens or 0)
            fill = idx % 2 == 0
            if fill:
                pdf.set_fill_color(249, 250, 251)
            timestamp = r.created_at.isoformat(sep=" ", timespec="seconds") if r.created_at else ""
            values = [
                timestamp,
                str(r.step_name or ""),
                f"{int(r.latency_ms or 0):,}",
                f"{tokens:,}",
                f"${float(r.estimated_cost_usd or 0):.4f}",
                str(r.status or ""),
            ]
            for i, val in enumerate(values):
                pdf.cell(col_widths[i], 5, _pdf_safe(val, 80), border=1, fill=fill)
            pdf.ln(5)

    pdf_bytes = bytes(pdf.output())
    headers = {
        "Content-Disposition": 'attachment; filename="opsflow-audit-trace.pdf"',
        "Cache-Control": "no-store",
    }
    return StreamingResponse(iter([pdf_bytes]), media_type="application/pdf", headers=headers)

