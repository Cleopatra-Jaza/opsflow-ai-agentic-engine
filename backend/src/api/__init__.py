"""Register RAG routes with the FastAPI application."""

from __future__ import annotations

from fastapi import FastAPI

from src.api.rag_routes import router as rag_router


def register_rag_routes(app: FastAPI) -> None:
    """Attach RAG endpoints to the app."""
    app.include_router(rag_router)
