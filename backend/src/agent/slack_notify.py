"""Slack HITL approval alert formatting and delivery."""

from __future__ import annotations

from typing import Any

import httpx

from src.core.config import get_settings
from src.core.logging import get_logger

logger = get_logger(__name__)


def _first_pending_action(state_values: dict[str, Any]) -> dict[str, Any]:
    messages = list(state_values.get("messages", []))
    for msg in reversed(messages):
        tool_calls = getattr(msg, "tool_calls", None) or []
        for call in tool_calls:
            name = (call.get("name") or "").strip()
            if name in {"issue_customer_refund", "send_customer_email"}:
                return {"tool_name": name, "tool_args": call.get("args", {}) or {}, "tool_call_id": call.get("id")}
    return {"tool_name": "sensitive_tool", "tool_args": {}, "tool_call_id": ""}


def build_hitl_slack_payload(*, tenant_id: str, thread_id: str, pending_action: dict[str, Any]) -> dict[str, Any]:
    args = pending_action.get("tool_args") or {}
    tool_name = str(pending_action.get("tool_name") or "sensitive_tool")
    order_id = args.get("order_id")
    amount = args.get("amount_usd")
    reason = args.get("reason") or args.get("subject") or "High-risk action requires Finance Manager approval"
    amount_text = f"${float(amount):,.2f}" if isinstance(amount, (int, float)) else (str(amount) if amount is not None else "N/A")
    order_text = f"#{order_id}" if order_id is not None else "N/A"
    approval_link = f"http://localhost:3000/?thread_id={thread_id}&approval=required"
    text = (
        f"HITL approval required for tenant {tenant_id}: "
        f"{tool_name} (Order {order_text}, Amount {amount_text})"
    )
    return {
        "text": text,
        "blocks": [
            {"type": "header", "text": {"type": "plain_text", "text": "OpsFlow HITL Approval Required"}},
            {
                "type": "section",
                "fields": [
                    {"type": "mrkdwn", "text": f"*Tenant ID:*\n{tenant_id}"},
                    {"type": "mrkdwn", "text": f"*Order ID:*\n{order_text}"},
                    {"type": "mrkdwn", "text": f"*Refund Amount:*\n{amount_text}"},
                    {"type": "mrkdwn", "text": f"*Tool:*\n{tool_name}"},
                ],
            },
            {"type": "section", "text": {"type": "mrkdwn", "text": f"*Risk Reason:*\n{reason}"}},
            {
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": f"*Approval Link:*\n<{approval_link}|Open OpsFlow Approval Queue>",
                },
            },
            {
                "type": "context",
                "elements": [
                    {"type": "mrkdwn", "text": f"Thread: `{thread_id}` • Policy gate: refunds > $500 / sensitive actions require approval"}
                ],
            },
        ],
        "metadata": {
            "tenant_id": tenant_id,
            "thread_id": thread_id,
            "order_id": order_id,
            "refund_amount_usd": amount,
            "risk_reason": reason,
            "approval_link": approval_link,
            "tool_name": tool_name,
        },
    }


async def notify_hitl_slack(*, tenant_id: str, thread_id: str, state_values: dict[str, Any]) -> dict[str, Any]:
    """Send or simulate a Slack HITL alert; returns stored alert state."""
    pending_action = _first_pending_action(state_values)
    payload = build_hitl_slack_payload(tenant_id=tenant_id, thread_id=thread_id, pending_action=pending_action)
    settings = get_settings()
    webhook = (settings.slack_webhook_url or "").strip()
    if not webhook:
        result = {
            "status": "simulated",
            "reason": "SLACK_WEBHOOK_URL not configured",
            "payload": payload,
        }
        logger.info("hitl.slack.simulated", tenant_id=tenant_id, thread_id=thread_id, tool=pending_action.get("tool_name"))
        return result

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(webhook, json=payload)
        ok = 200 <= resp.status_code < 300
        result = {
            "status": "sent" if ok else "failed",
            "http_status": resp.status_code,
            "payload": payload,
            "response_text": resp.text[:500],
        }
        if ok:
            logger.info("hitl.slack.sent", tenant_id=tenant_id, thread_id=thread_id, status_code=resp.status_code)
        else:
            logger.warning("hitl.slack.failed", tenant_id=tenant_id, thread_id=thread_id, status_code=resp.status_code)
        return result
    except Exception as exc:
        logger.warning("hitl.slack.error", tenant_id=tenant_id, thread_id=thread_id, error=str(exc))
        return {
            "status": "failed",
            "error": str(exc),
            "payload": payload,
        }
