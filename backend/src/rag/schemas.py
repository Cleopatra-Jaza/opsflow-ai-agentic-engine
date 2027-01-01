"""Pydantic v2 schemas for the RAG ingestion and retrieval pipeline."""

from __future__ import annotations

from pydantic import BaseModel, Field


class ChunkMetadata(BaseModel):
    """Metadata attached to a document chunk."""

    filename: str
    page_number: int = Field(..., ge=1)
    section_header: str = ""
    chunk_index: int = Field(..., ge=0)


class DocumentChunkCreate(BaseModel):
    """Payload for creating/indexing a document chunk."""

    content: str = Field(..., min_length=1)
    metadata: ChunkMetadata


class RetrievedChunk(BaseModel):
    """A retrieved chunk with hybrid and rerank scores."""

    id: int
    filename: str
    page_number: int
    section_header: str
    content: str
    vector_score: float = 0.0
    bm25_score: float = 0.0
    rrf_score: float = 0.0
    rerank_score: float = 0.0
    citation: str = Field(..., description='Formatted citation, e.g. "[Page X]".')


class IngestionResponse(BaseModel):
    """Result of a PDF ingestion operation."""

    filename: str
    total_pages: int
    total_chunks: int
    latency_ms: float
    status: str
    document_id: int | None = None


class DocumentIngestionStatus(BaseModel):
    id: int
    filename: str
    status: str
    total_pages: int = 0
    total_chunks: int = 0
    chunk_count: int = 0
    error_message: str | None = None
    created_at: str | None = None
    updated_at: str | None = None
