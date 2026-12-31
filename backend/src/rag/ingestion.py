"""PDF ingestion pipeline: parse, chunk, embed (Gemini), and persist to Postgres."""

from __future__ import annotations

import asyncio
from typing import Sequence

from langchain_google_genai import GoogleGenerativeAIEmbeddings
from sqlalchemy import delete, func, update
from sqlalchemy.ext.asyncio import AsyncSession

from src.agent.guardrails import ensure_safe_text
from src.core.config import get_settings
from src.core.database import AuditLog, DocumentChunk
from src.core.logging import get_logger
from src.core.observability import Timer, calculate_token_cost_usd
from src.rag.chunker import extract_and_chunk_pdf
from src.rag.schemas import DocumentChunkCreate, IngestionResponse

logger = get_logger(__name__)

_EMBED_BATCH_SIZE = 32


async def ingest_pdf_document(
    session: AsyncSession,
    file_bytes: bytes,
    filename: str,
) -> IngestionResponse:
    """Ingest a PDF into the vector store (idempotent per filename).

    Steps:
    1. Parse/chunk the PDF.
    2. Delete existing chunks for the same filename.
    3. Generate Gemini embeddings in batches.
    4. Bulk insert DocumentChunk rows with computed FTS vector.
    5. Record latency/usage in AuditLog.
    """
    settings = get_settings()
    timer = Timer().start()

    chunks = extract_and_chunk_pdf(file_bytes=file_bytes, filename=filename)
    total_pages = max((c.metadata.page_number for c in chunks), default=0)

    # Prompt-injection guardrail: scan extracted chunks before embedding/persisting.
    for chunk in chunks:
        ensure_safe_text(
            chunk.content,
            source=f"uploaded_pdf:{filename}:page_{chunk.metadata.page_number}:chunk_{chunk.metadata.chunk_index}",
        )

    # Idempotent re-upload: replace previous rows for this filename.
    await session.execute(delete(DocumentChunk).where(DocumentChunk.filename == filename))

    if not chunks:
        timer.stop()
        await _record_audit(
            session,
            filename=filename,
            latency_ms=timer.elapsed_ms,
            total_chunks=0,
            prompt_tokens=0,
            model=settings.embedding_model,
            status="ok",
            note="no_extractable_text",
        )
        return IngestionResponse(
            filename=filename,
            total_pages=total_pages,
            total_chunks=0,
            latency_ms=float(timer.elapsed_ms),
            status="ok_no_content",
        )

    embeddings = _build_embeddings_client(settings)
    vectors, prompt_tokens = await _embed_chunks(embeddings, chunks, model=settings.embedding_model)

    rows: list[DocumentChunk] = []
    for chunk, vector in zip(chunks, vectors, strict=True):
        rows.append(
            DocumentChunk(
                filename=chunk.metadata.filename,
                page_number=chunk.metadata.page_number,
                section_header=chunk.metadata.section_header,
                content=chunk.content,
                embedding=vector,
            )
        )

    session.add_all(rows)
    # Flush so rows are assigned IDs and constraints are checked before commit.
    await session.flush()

    timer.stop()
    await _record_audit(
        session,
        filename=filename,
        latency_ms=timer.elapsed_ms,
        total_chunks=len(rows),
        prompt_tokens=prompt_tokens,
        model=settings.embedding_model,
        status="ok",
        note=None,
    )

    logger.info(
        "rag.ingestion.completed",
        filename=filename,
        total_pages=total_pages,
        total_chunks=len(rows),
        latency_ms=timer.elapsed_ms,
        prompt_tokens=prompt_tokens,
    )
    return IngestionResponse(
        filename=filename,
        total_pages=total_pages,
        total_chunks=len(rows),
        latency_ms=float(timer.elapsed_ms),
        status="ok",
    )


def _build_embeddings_client(settings: object) -> GoogleGenerativeAIEmbeddings:
    # settings is typed as Any-like here to keep module import-light in tests.
    kwargs: dict[str, object] = {
        "model": getattr(settings, "embedding_model"),
        "google_api_key": getattr(settings, "google_api_key"),
    }
    # `models/gemini-embedding-001` supports configurable output dimensions.
    # Keep 768 to match the existing pgvector column.
    output_dimensionality = getattr(settings, "embedding_dimensions", None)
    model_name = str(getattr(settings, "embedding_model", ""))
    if output_dimensionality and "gemini-embedding-001" in model_name:
        kwargs["output_dimensionality"] = int(output_dimensionality)
    return GoogleGenerativeAIEmbeddings(**kwargs)


async def _embed_chunks(
    embeddings: GoogleGenerativeAIEmbeddings,
    chunks: Sequence[DocumentChunkCreate],
    *,
    model: str,
) -> tuple[list[list[float]], int]:
    """Embed chunk contents in batches. Returns (vectors, estimated_prompt_tokens)."""
    texts = [c.content for c in chunks]
    vectors: list[list[float]] = []

    for i in range(0, len(texts), _EMBED_BATCH_SIZE):
        batch = texts[i : i + _EMBED_BATCH_SIZE]
        # langchain-google-genai embed_documents is synchronous; run off the event loop.
        batch_vectors = await asyncio.to_thread(embeddings.embed_documents, batch)
        # Enforce 768-dim storage contract (gemini-embedding-001 is Matryoshka/truncatable).
        vectors.extend([list(vec[:768]) for vec in batch_vectors])

    # Gemini embeddings API may not always return token usage; estimate conservatively.
    prompt_tokens = _estimate_tokens(texts)
    # Record a zero-cost usage footprint for observability consistency.
    _ = calculate_token_cost_usd(model, prompt_tokens=prompt_tokens, completion_tokens=0)
    return vectors, prompt_tokens


def _estimate_tokens(texts: Sequence[str]) -> int:
    """Rough token estimate (~4 chars/token) used when provider usage is unavailable."""
    total_chars = sum(len(t) for t in texts)
    return max(1, total_chars // 4) if total_chars else 0


async def _record_audit(
    session: AsyncSession,
    *,
    filename: str,
    latency_ms: int,
    total_chunks: int,
    prompt_tokens: int,
    model: str,
    status: str,
    note: str | None,
) -> None:
    cost = calculate_token_cost_usd(model, prompt_tokens=prompt_tokens, completion_tokens=0)
    session.add(
        AuditLog(
            thread_id=None,
            step_name="rag.ingest_pdf_document",
            latency_ms=latency_ms,
            prompt_tokens=prompt_tokens,
            completion_tokens=0,
            estimated_cost_usd=cost,
            status=status,
            metadata_json={
                "filename": filename,
                "total_chunks": total_chunks,
                "model": model,
                "note": note,
            },
        )
    )
    await session.flush()
