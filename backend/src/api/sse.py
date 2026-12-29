"""Server-Sent Events (SSE) helpers for streaming agent responses.

SSE is used to stream tokens, tool events, and status updates to the frontend
without requiring WebSocket infrastructure.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any

from fastapi.responses import StreamingResponse

SSE_CONTENT_TYPE = "text/event-stream"


def format_sse_event(*, event: str, data: dict[str, Any], event_id: str | None = None) -> str:
    """Format a single SSE frame."""
    lines: list[str] = []
    if event_id:
        lines.append(f"id: {event_id}")
    lines.append(f"event: {event}")
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    for line in payload.splitlines():
        lines.append(f"data: {line}")
    lines.append("")  # blank line terminates the event
    return "\n".join(lines) + "\n"


async def event_stream(generator: AsyncIterator[dict[str, Any]]) -> AsyncIterator[str]:
    """Yield SSE frames from an async generator of event dicts.

    Each yielded dict must contain `event` and `data` keys; `id` is optional.
    """
    try:
        async for item in generator:
            yield format_sse_event(
                event=item["event"],
                data=item.get("data", {}),
                event_id=item.get("id"),
            )
    except Exception as exc:
        # Emit a terminal error event so clients can handle failures gracefully.
        yield format_sse_event(
            event="error",
            data={"message": "stream_error", "detail": str(exc)},
        )
    finally:
        yield format_sse_event(event="done", data={"status": "complete"})


def sse_response(generator: AsyncIterator[dict[str, Any]]) -> StreamingResponse:
    """Wrap an async event generator as a StreamingResponse."""
    return StreamingResponse(
        event_stream(generator),
        media_type=SSE_CONTENT_TYPE,
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",  # disable proxy buffering (nginx)
        },
    )
