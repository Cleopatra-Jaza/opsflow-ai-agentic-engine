"""API middleware registration.

Centralizes cross-cutting concerns (request IDs, timing, CORS) so `main.py`
stays small and declarative.
"""

from __future__ import annotations

import time
import uuid
from collections.abc import Callable

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from src.core.config import Settings
from src.core.logging import get_logger

logger = get_logger(__name__)


def register_middleware(app: FastAPI, settings: Settings) -> None:
    """Attach middleware to the FastAPI application."""
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*", "Authorization", "Content-Type"],
    )

    @app.middleware("http")
    async def request_context_middleware(request: Request, call_next: Callable) -> Response:
        """Attach a request ID and emit structured access logs."""
        request_id = request.headers.get("x-request-id", str(uuid.uuid4()))
        request.state.request_id = request_id
        start = time.perf_counter()

        response: Response = await call_next(request)

        duration_ms = (time.perf_counter() - start) * 1000
        response.headers["x-request-id"] = request_id
        logger.info(
            "http.request",
            request_id=request_id,
            method=request.method,
            path=request.url.path,
            status_code=response.status_code,
            duration_ms=round(duration_ms, 2),
        )
        return response
