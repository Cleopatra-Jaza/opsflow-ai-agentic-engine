"""Pydantic schemas for the public API."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Service health probe response."""

    status: Literal["ok", "degraded", "error"]
    database: Literal["ok", "error"]


class ChatRequest(BaseModel):
    """Inbound chat request from the frontend or API client."""

    session_id: str = Field(..., min_length=1, max_length=128, description="Client session/thread ID.")
    message: str = Field(..., min_length=1, max_length=8000, description="User message.")
    user_id: str | None = Field(default=None, max_length=128)
    stream: bool = Field(default=True, description="Whether to stream the response via SSE.")
    metadata: dict[str, Any] = Field(default_factory=dict)


class EvidenceItem(BaseModel):
    """A cited evidence chunk returned with an answer."""

    chunk_id: str
    source: str
    score: float
    snippet: str


class ChatResponse(BaseModel):
    """Non-streaming chat response."""

    session_id: str
    message: str
    evidence: list[EvidenceItem] = Field(default_factory=list)


class IngestRequest(BaseModel):
    """Request to ingest documents from a path."""

    path: str = Field(..., min_length=1, description="Path to a file or directory to ingest.")
    collection: str = Field(default="default", min_length=1, max_length=100)


class IngestResponse(BaseModel):
    """Acknowledgement of an ingestion request."""

    documents_ingested: int = Field(..., ge=0)
    chunks_indexed: int = Field(..., ge=0)
    collection: str
