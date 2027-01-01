"""Agent SSE streaming, approvals, and trace endpoints."""

from __future__ import annotations

import json
import time
import uuid
from collections import OrderedDict
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from pydantic import BaseModel, Field
from sqlalchemy import select

from src.agent.checkpointer import get_checkpointer_pool
from src.agent.graph import get_graph
from src.agent.guardrails import ensure_safe_text
from src.agent.pii_guard import redact_pii
from src.agent.slack_notify import notify_hitl_slack
from src.agent.tools import SENSITIVE_TOOL_NAMES
from src.core.auth import CurrentUser, get_current_user, require_finance_admin
from src.core.budget import get_tenant_budget_status
from src.core.config import get_settings
from src.core.database import AsyncSessionLocal, AuditLog
from src.core.logging import get_logger
from src.core.observability import calculate_token_cost_usd
from src.core.redis_client import get_redis
from src.core.security import get_current_tenant_id

logger = get_logger(__name__)

integrations_router = APIRouter(prefix="/api/v1/integrations", tags=["integrations"])


@integrations_router.get("/status")
async def integrations_status(current_user: CurrentUser = Depends(get_current_user)) -> dict[str, Any]:
    """Report whether live Slack HITL notifications are configured (scoped to authenticated tenant)."""
    configured = bool(get_settings().slack_webhook_url)
    return {
        "slack_configured": configured,
        "mode": "live" if configured else "simulated",
        "tenant_id": current_user.tenant_id,
    }


router = APIRouter(prefix="/api/v1/agent", tags=["agent"])

_known_thread_ids: OrderedDict[str, None] = OrderedDict()
_THREAD_REGISTRY_MAX = 200


def _register_thread(thread_id: str) -> None:
    tid = (thread_id or "").strip()
    if not tid:
        return
    _known_thread_ids.pop(tid, None)
    _known_thread_ids[tid] = None
    while len(_known_thread_ids) > _THREAD_REGISTRY_MAX:
        _known_thread_ids.popitem(last=False)


class StreamRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=8000)
    thread_id: str | None = None
    use_cache: bool = True


class ApproveRequest(BaseModel):
    thread_id: str = Field(..., min_length=1)
    approved: bool
    reviewer_note: str | None = None


def _sse(event: dict[str, Any]) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False, default=str)}\n\n"


def _is_read_only_query(message: str) -> bool:
    lowered = message.lower()
    mutation_markers = ["refund", "send email", "email ", "cancel", "update order", "issue "]
    return not any(marker in lowered for marker in mutation_markers)


def _extract_citations(messages: list[Any]) -> list[dict[str, Any]]:
    citations: list[dict[str, Any]] = []
    seen: set[tuple[str, int]] = set()
    for msg in messages:
        if getattr(msg, "type", "") != "tool":
            continue
        name = getattr(msg, "name", "")
        if name != "search_company_policy":
            continue
        content = getattr(msg, "content", "")
        try:
            payload = json.loads(content) if isinstance(content, str) else content
        except Exception:
            continue
        for item in (payload or {}).get("results", []) if isinstance(payload, dict) else []:
            key = (str(item.get("filename", "")), int(item.get("page_number") or 0))
            if key in seen:
                continue
            seen.add(key)
            citations.append(
                {
                    "citation": item.get("citation"),
                    "page_number": item.get("page_number"),
                    "section_header": item.get("section_header"),
                    "filename": item.get("filename"),
                }
            )
    return citations


def _extract_usage(messages: list[Any]) -> tuple[int, int, float]:
    prompt_tokens = 0
    completion_tokens = 0
    model = "gemini-3.5-flash-lite"
    for msg in messages:
        if getattr(msg, "type", "") != "ai":
            continue
        meta = getattr(msg, "usage_metadata", None) or {}
        prompt_tokens += int(meta.get("input_tokens") or meta.get("prompt_token_count") or 0)
        completion_tokens += int(meta.get("output_tokens") or meta.get("candidates_token_count") or 0)
        resp_meta = getattr(msg, "response_metadata", None) or {}
        model = resp_meta.get("model_name") or resp_meta.get("model") or model
    total_tokens = prompt_tokens + completion_tokens
    cost = calculate_token_cost_usd(model, prompt_tokens=prompt_tokens, completion_tokens=completion_tokens)
    return total_tokens, prompt_tokens, cost


def _last_ai_content(messages: list[Any]) -> str:
    for msg in reversed(messages):
        if getattr(msg, "type", "") == "ai":
            content = getattr(msg, "content", "")
            if isinstance(content, str):
                return content
            if isinstance(content, list):
                # Gemini can return content blocks.
                parts: list[str] = []
                for block in content:
                    if isinstance(block, dict) and block.get("type") == "text":
                        parts.append(str(block.get("text", "")))
                    elif isinstance(block, str):
                        parts.append(block)
                return "\n".join([p for p in parts if p]).strip()
            return str(content)
    return ""


async def _stream_graph(
    *,
    input_payload: Any,
    config: dict[str, Any],
    thread_id: str,
) -> AsyncIterator[str]:
    graph = get_graph()
    started = time.perf_counter()
    final_messages: list[Any] = []
    total_tokens = 0
    total_cost = 0.0

    try:
        async for event in graph.astream(input_payload, config=config, stream_mode="updates"):
            # event is dict like {"node_name": {state_update}}
            for node_name, update in (event or {}).items():
                node_started = time.perf_counter()
                detail = "completed"
                messages = (update or {}).get("messages", []) if isinstance(update, dict) else []
                if not isinstance(messages, list):
                    messages = [messages]
                for msg in messages:
                    final_messages.append(msg)
                    msg_type = getattr(msg, "type", "")
                    if msg_type == "ai":
                        tool_calls = getattr(msg, "tool_calls", None) or []
                        if tool_calls:
                            detail = f"tool_calls={[c.get('name') for c in tool_calls]}"
                    elif msg_type == "tool":
                        detail = f"tool_result:{getattr(msg, 'name', 'tool')}"

                latency_ms = round((time.perf_counter() - node_started) * 1000, 2)
                yield _sse({"type": "trace", "node": node_name, "detail": detail, "latency_ms": latency_ms})

        # After stream, inspect state for interrupt / final answer.
        state = await graph.aget_state(config)
        state_messages = list(state.values.get("messages", [])) if state and state.values else final_messages
        next_nodes = list(state.next) if state else []
        citations = _extract_citations(state_messages)
        tokens, _, cost = _extract_usage(state_messages)
        total_tokens = tokens
        total_cost = cost

        if next_nodes and "sensitive_tools" in next_nodes:
            last_ai = None
            for msg in reversed(state_messages):
                if isinstance(msg, AIMessage) and getattr(msg, "tool_calls", None):
                    last_ai = msg
                    break
            pending_calls = []
            if last_ai:
                for call in (last_ai.tool_calls or []):
                    if call.get("name") in SENSITIVE_TOOL_NAMES:
                        pending_calls.append(call)

            tenant_id = get_current_tenant_id()
            slack_alert = await notify_hitl_slack(tenant_id=tenant_id, thread_id=thread_id, state_values=state.values or {})
            for call in pending_calls or [{"name": "sensitive_tool", "args": {}, "id": ""}]:
                yield _sse(
                    {
                        "type": "approval_required",
                        "thread_id": thread_id,
                        "tool_name": call.get("name"),
                        "tool_args": call.get("args", {}),
                        "reason": "High-stakes action paused by HITL safety gate",
                        "slack_alert": slack_alert,
                    }
                )
            # also persist a trace marker
            await _record_trace(
                thread_id=thread_id,
                step_name="agent.approval_required",
                latency_ms=int((time.perf_counter() - started) * 1000),
                tokens=total_tokens,
                cost=total_cost,
                status="paused",
                metadata={
                    "next_nodes": next_nodes,
                    "pending_tools": [c.get("name") for c in pending_calls],
                    "slack_alert": slack_alert,
                },
            )
        else:
            answer = _last_ai_content(state_messages)
            yield _sse({"type": "answer", "content": answer, "citations": citations})
            await _record_trace(
                thread_id=thread_id,
                step_name="agent.stream.completed",
                latency_ms=int((time.perf_counter() - started) * 1000),
                tokens=total_tokens,
                cost=total_cost,
                status="ok",
                metadata={"citations_count": len(citations)},
            )
            # Cache read-only answers.
            # (caller handles cache set)

        yield _sse(
            {
                "type": "metrics",
                "latency_ms": round((time.perf_counter() - started) * 1000, 2),
                "tokens": total_tokens,
                "estimated_cost_usd": total_cost,
            }
        )
        yield _sse({"type": "done"})
    except Exception as exc:
        logger.exception("agent.stream.error", thread_id=thread_id)
        yield _sse({"type": "error", "message": str(exc)})
        yield _sse({"type": "done"})


async def _record_trace(
    *,
    thread_id: str | None,
    step_name: str,
    latency_ms: int,
    tokens: int,
    cost: float,
    status: str,
    metadata: dict[str, Any] | None,
) -> None:
    try:
        tenant_id = get_current_tenant_id()
        async with AsyncSessionLocal() as session:
            session.add(
                AuditLog(
                    tenant_id=tenant_id,
                    thread_id=thread_id,
                    step_name=step_name,
                    latency_ms=latency_ms,
                    prompt_tokens=max(tokens, 0),
                    completion_tokens=0,
                    estimated_cost_usd=float(cost),
                    status=status,
                    metadata_json=metadata,
                )
            )
            await session.commit()
    except Exception:
        logger.warning("agent.trace_record_failed", thread_id=thread_id, step_name=step_name)


@router.post("/stream")
async def stream_agent(
    request: StreamRequest,
    current_user: CurrentUser = Depends(get_current_user),
) -> StreamingResponse:
    """Stream agent execution as SSE events."""
    tenant_id = current_user.tenant_id
    thread_id = request.thread_id or str(uuid.uuid4())
    _register_thread(thread_id)
    config = {"configurable": {"thread_id": thread_id}}
    message = request.message.strip()
    try:
        ensure_safe_text(message, source="user_message")

    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    async with AsyncSessionLocal() as session:
        budget = await get_tenant_budget_status(session, tenant_id)
    if budget.exceeded:
        raise HTTPException(
            status_code=402,
            detail="Tenant monthly AI budget exceeded",
            headers={
                "X-Budget-Limit-USD": f"{budget.monthly_budget_usd:.4f}",
                "X-Budget-Spend-USD": f"{budget.month_to_date_spend_usd:.4f}",
            },
        )

    pii = redact_pii(message)
    safe_message = pii.text
    if pii.total > 0:
        logger.info("agent.pii.redacted", thread_id=thread_id, total=pii.total, counts=pii.counts)
        await _record_trace(
            thread_id=thread_id,
            step_name="security.pii_redaction",
            latency_ms=0,
            tokens=0,
            cost=0.0,
            status="ok",
            metadata={"redacted_total": pii.total, "counts": pii.counts, "shield": "pii_redaction_active"},
        )

    # Simple cache for read-only queries.
    if request.use_cache and _is_read_only_query(safe_message):
        try:
            redis = get_redis()
            cached = await redis.get_cached_response(safe_message, namespace="agent:answer")
            if cached:
                payload = json.loads(cached)
                cached_citations = payload.get("citations") or []
                # Ignore stale/empty-citation cache entries so policy lookups can recover.
                if cached_citations:
                    async def cached_stream() -> AsyncIterator[str]:
                        yield _sse({"type": "trace", "node": "cache", "detail": "cache_hit", "latency_ms": 0})
                        yield _sse({"type": "answer", "content": payload.get("content", ""), "citations": cached_citations})
                        yield _sse({"type": "metrics", "latency_ms": 0, "tokens": 0, "estimated_cost_usd": 0.0, "cached": True})
                        yield _sse({"type": "done"})

                    return StreamingResponse(cached_stream(), media_type="text/event-stream")
        except Exception:
            logger.warning("agent.cache.read_failed")

    async def event_generator() -> AsyncIterator[str]:
        # Immediate feedback so the UI never appears frozen while graph/model initializes.
        yield _sse({"type": "trace", "node": "orchestrator", "detail": "Starting agent workflow..." + (f" (PII redacted: {pii.total})" if pii.total > 0 else ""), "latency_ms": 0})
        if pii.total > 0:
            yield _sse({"type": "trace", "node": "pii_guard", "detail": f"Redacted PII fields before LLM: {pii.counts}", "latency_ms": 0})
        # Wrap to capture final answer for caching.
        collected_answer: str = ""
        collected_citations: list[dict[str, Any]] = []
        try:
            async for chunk in _stream_graph(
                input_payload={"messages": [HumanMessage(content=safe_message)], "thread_id": thread_id},
                config=config,
                thread_id=thread_id,
            ):
                # Peek at answer events for cache population.
                if chunk.startswith("data: "):
                    try:
                        evt = json.loads(chunk[len("data: "):].strip())
                        if evt.get("type") == "answer":
                            collected_answer = evt.get("content", "")
                            collected_citations = evt.get("citations", [])
                    except Exception:
                        pass
                yield chunk
        except Exception as exc:
            logger.exception("agent.stream.unhandled", thread_id=thread_id)
            yield _sse({"type": "error", "message": str(exc)})
            yield _sse({"type": "answer", "content": f"Error: {exc}", "citations": []})
            yield _sse({"type": "done"})
            return

        if request.use_cache and _is_read_only_query(safe_message) and collected_answer and collected_citations:
            try:
                redis = get_redis()
                await redis.set_cached_response(
                    safe_message,
                    json.dumps({"content": collected_answer, "citations": collected_citations}, ensure_ascii=False),
                    namespace="agent:answer",
                    ttl_seconds=300,
                )
            except Exception:
                logger.warning("agent.cache.write_failed")

    headers = {"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"}
    return StreamingResponse(event_generator(), media_type="text/event-stream", headers=headers)


async def _list_thread_ids_from_postgres() -> list[str]:
    """Best-effort thread-id discovery for Postgres checkpointer."""
    pool = get_checkpointer_pool()
    if pool is None:
        return []
    try:
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                # LangGraph checkpoint tables (v2.x): checkpoints(thread_id, ...)
                await cur.execute(
                    """
                    SELECT DISTINCT thread_id
                    FROM checkpoints
                    ORDER BY thread_id DESC
                    LIMIT 100
                    """
                )
                rows = await cur.fetchall()
        return [str(r[0]) for r in rows if r and r[0]]
    except Exception:
        # Postgres schema/table may not exist in fallback/memory mode.
        logger.debug("agent.approvals.postgres_thread_scan_unavailable")
        return []


def _merge_thread_ids(*groups: list[str]) -> list[str]:
    merged: list[str] = []
    seen: set[str] = set()
    for group in groups:
        for tid in group:
            if not tid or tid in seen:
                continue
            seen.add(tid)
            merged.append(tid)
    return merged


async def _latest_slack_alerts(thread_ids: list[str]) -> dict[str, dict[str, Any]]:
    if not thread_ids:
        return {}
    try:
        async with AsyncSessionLocal() as session:
            result = await session.execute(
                select(AuditLog)
                .where(AuditLog.thread_id.in_(thread_ids), AuditLog.step_name == "agent.approval_required")
                .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            )
            rows = result.scalars().all()
        out: dict[str, dict[str, Any]] = {}
        for row in rows:
            tid = row.thread_id or ""
            if tid and tid not in out:
                meta = row.metadata_json or {}
                alert = meta.get("slack_alert")
                if isinstance(alert, dict):
                    out[tid] = alert
        return out
    except Exception:
        return {}


async def _collect_pending_approvals(graph: Any, thread_ids: list[str]) -> list[dict[str, Any]]:
    approvals: list[dict[str, Any]] = []
    slack_by_thread = await _latest_slack_alerts(thread_ids)
    for thread_id in thread_ids:
        try:
            config = {"configurable": {"thread_id": thread_id}}
            state = await graph.aget_state(config)
            if not state or not state.next:
                continue
            if "sensitive_tools" not in list(state.next):
                continue
            messages = list(state.values.get("messages", []))
            pending: list[dict[str, Any]] = []
            for msg in reversed(messages):
                if isinstance(msg, AIMessage) and getattr(msg, "tool_calls", None):
                    for call in msg.tool_calls:
                        if call.get("name") in SENSITIVE_TOOL_NAMES:
                            pending.append(
                                {
                                    "tool_name": call.get("name"),
                                    "tool_args": call.get("args", {}),
                                    "tool_call_id": call.get("id"),
                                }
                            )
                    break
            approvals.append(
                {
                    "thread_id": thread_id,
                    "next": list(state.next),
                    "pending_actions": pending,
                    "slack_alert": slack_by_thread.get(thread_id),
                }
            )
        except Exception:
            # Ignore per-thread inspection failures; keep listing best-effort.
            continue
    return approvals


@router.get("/approvals")
async def list_approvals(current_user: CurrentUser = Depends(get_current_user)) -> dict[str, Any]:
    """List paused threads awaiting Human-in-the-Loop approval."""
    graph = get_graph()
    registry_ids = list(reversed(list(_known_thread_ids.keys())))
    postgres_ids = await _list_thread_ids_from_postgres()
    thread_ids = _merge_thread_ids(registry_ids, postgres_ids)
    approvals = await _collect_pending_approvals(graph, thread_ids)
    return {"count": len(approvals), "approvals": approvals}


@router.post("/approve")
async def approve_action(
    request: ApproveRequest,
    current_user: CurrentUser = Depends(require_finance_admin),
) -> StreamingResponse:
    """Approve or reject a paused sensitive action and resume the graph (SSE)."""
    tenant_id = current_user.tenant_id
    graph = get_graph()
    thread_id = request.thread_id
    config = {"configurable": {"thread_id": thread_id}}
    state = await graph.aget_state(config)
    if not state or not state.next:
        raise HTTPException(status_code=404, detail="No paused agent run found for this thread_id.")
    if "sensitive_tools" not in list(state.next):
        raise HTTPException(status_code=409, detail="Thread is not paused for sensitive tool approval.")

    if request.approved:
        async with AsyncSessionLocal() as session:
            budget = await get_tenant_budget_status(session, tenant_id)
        if budget.exceeded:
            raise HTTPException(
                status_code=402,
                detail="Tenant monthly AI budget exceeded",
                headers={
                    "X-Budget-Limit-USD": f"{budget.monthly_budget_usd:.4f}",
                    "X-Budget-Spend-USD": f"{budget.month_to_date_spend_usd:.4f}",
                },
            )

    async def event_generator() -> AsyncIterator[str]:
        try:
            if request.approved:
                yield _sse({"type": "trace", "node": "approval", "detail": "approved", "latency_ms": 0})
                # Resume execution; None input continues from interrupt.
                async for chunk in _stream_graph(input_payload=None, config=config, thread_id=thread_id):
                    yield chunk
                return

            # Rejection: inject ToolMessages for pending sensitive tool calls, then resume.
            messages = list(state.values.get("messages", []))
            pending_calls: list[dict[str, Any]] = []
            for msg in reversed(messages):
                if isinstance(msg, AIMessage) and getattr(msg, "tool_calls", None):
                    pending_calls = [c for c in msg.tool_calls if c.get("name") in SENSITIVE_TOOL_NAMES]
                    break

            rejection_note = request.reviewer_note or "Rejected by human reviewer."
            rejection_messages = [
                ToolMessage(
                    tool_call_id=call.get("id", ""),
                    name=call.get("name", "unknown_tool"),
                    content=json.dumps(
                        {
                            "status": "rejected",
                            "reason": rejection_note,
                            "tool_name": call.get("name"),
                            "tool_args": call.get("args", {}),
                        },
                        ensure_ascii=False,
                    ),
                )
                for call in pending_calls
            ]
            if not rejection_messages:
                rejection_messages = [
                    ToolMessage(
                        tool_call_id="rejected",
                        name="sensitive_tool",
                        content=json.dumps({"status": "rejected", "reason": rejection_note}),
                    )
                ]

            # Mark the sensitive_tools node as having produced rejection messages.
            await graph.aupdate_state(config, {"messages": rejection_messages}, as_node="sensitive_tools")
            yield _sse({"type": "trace", "node": "approval", "detail": "rejected", "latency_ms": 0})

            async for chunk in _stream_graph(input_payload=None, config=config, thread_id=thread_id):
                yield chunk
        except Exception as exc:
            logger.exception("agent.approve.error", thread_id=thread_id)
            yield _sse({"type": "error", "message": str(exc)})
            yield _sse({"type": "done"})

    headers = {"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"}
    return StreamingResponse(event_generator(), media_type="text/event-stream", headers=headers)


@router.get("/traces")
async def get_traces(limit: int = 50, current_user: CurrentUser = Depends(get_current_user)) -> dict[str, Any]:
    """Return recent audit log entries for the Live Execution Trace panel."""
    safe_limit = max(1, min(limit, 200))
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(AuditLog)
            .where(AuditLog.tenant_id == current_user.tenant_id)
            .order_by(AuditLog.created_at.desc())
            .limit(safe_limit)
        )
        rows = result.scalars().all()
    return {
        "count": len(rows),
        "traces": [
            {
                "id": row.id,
                "thread_id": row.thread_id,
                "step_name": row.step_name,
                "latency_ms": row.latency_ms,
                "prompt_tokens": row.prompt_tokens,
                "completion_tokens": row.completion_tokens,
                "estimated_cost_usd": row.estimated_cost_usd,
                "status": row.status,
                "metadata": row.metadata_json,
                "created_at": row.created_at,
            }
            for row in rows
        ],
    }






