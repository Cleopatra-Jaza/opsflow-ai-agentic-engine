"""Hybrid retrieval: pgvector cosine similarity + PostgreSQL full-text BM25/ts_rank.

Results are fused with Reciprocal Rank Fusion (RRF) for robust ranking.
"""

from __future__ import annotations

import asyncio

from langchain_google_genai import GoogleGenerativeAIEmbeddings
from sqlalchemy import bindparam, text
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import get_settings
from src.core.logging import get_logger
from src.rag.schemas import RetrievedChunk

logger = get_logger(__name__)

RRF_K = 60


async def hybrid_retrieve(
    session: AsyncSession,
    query: str,
    top_k: int = 12,
) -> list[RetrievedChunk]:
    """Retrieve top candidates using vector + lexical search fused by RRF.

    Both searches are executed and merged in Python (RRF) to keep SQL portable
    and transparent. Each branch fetches `top_k` candidates.
    """
    settings = get_settings()
    embeddings = GoogleGenerativeAIEmbeddings(
        model=settings.embedding_model,
        google_api_key=settings.google_api_key,
    )
    query_embedding = await asyncio.to_thread(embeddings.embed_query, query)

    vector_rows = await _vector_search(session, query_embedding=query_embedding, top_k=top_k)
    keyword_rows = await _keyword_search(session, query=query, top_k=top_k)

    fused = _rrf_fuse(vector_rows=vector_rows, keyword_rows=keyword_rows)
    fused.sort(key=lambda item: item["rrf_score"], reverse=True)
    top = fused[:top_k]

    results: list[RetrievedChunk] = []
    for row in top:
        page_number = int(row.get("page_number") or 0)
        citation = f"[Page {page_number}]" if page_number > 0 else "[Page ?]"
        results.append(
            RetrievedChunk(
                id=int(row["id"]),
                filename=row.get("filename") or "",
                page_number=page_number,
                section_header=row.get("section_header") or "",
                content=row.get("content") or "",
                vector_score=float(row.get("vector_score") or 0.0),
                bm25_score=float(row.get("bm25_score") or 0.0),
                rrf_score=float(row.get("rrf_score") or 0.0),
                rerank_score=0.0,
                citation=citation,
            )
        )

    logger.info(
        "rag.hybrid_retrieve.completed",
        query_length=len(query),
        vector_candidates=len(vector_rows),
        keyword_candidates=len(keyword_rows),
        fused_results=len(results),
    )
    return results


async def _vector_search(
    session: AsyncSession,
    *,
    query_embedding: list[float],
    top_k: int,
) -> list[dict]:
    # pgvector cosine distance: smaller is closer. Convert to similarity score.
    stmt = text(
        """
        SELECT
            id,
            filename,
            page_number,
            section_header,
            content,
            1 - (embedding <=> CAST(:query_embedding AS vector)) AS vector_score
        FROM document_chunks
        WHERE embedding IS NOT NULL
        ORDER BY embedding <=> CAST(:query_embedding AS vector)
        LIMIT :limit
        """
    ).bindparams(bindparam("query_embedding"))
    result = await session.execute(
        stmt,
        {"query_embedding": str(query_embedding), "limit": top_k},
    )
    return [dict(row) for row in result.mappings().all()]


async def _keyword_search(session: AsyncSession, *, query: str, top_k: int) -> list[dict]:
    stmt = text(
        """
        SELECT
            id,
            filename,
            page_number,
            section_header,
            content,
            ts_rank_cd(
                search_vector,
                plainto_tsquery('english', :query)
            ) AS bm25_score
        FROM document_chunks
        WHERE search_vector @@ plainto_tsquery('english', :query)
        ORDER BY bm25_score DESC
        LIMIT :limit
        """
    )
    result = await session.execute(stmt, {"query": query, "limit": top_k})
    return [dict(row) for row in result.mappings().all()]


def _rrf_fuse(*, vector_rows: list[dict], keyword_rows: list[dict]) -> list[dict]:
    """Fuse vector and keyword rankings using Reciprocal Rank Fusion."""
    fused: dict[int, dict] = {}

    for rank, row in enumerate(vector_rows, start=1):
        chunk_id = int(row["id"])
        entry = fused.setdefault(chunk_id, _base_row(row))
        entry["vector_score"] = float(row.get("vector_score") or 0.0)
        entry["rrf_score"] += 1.0 / (RRF_K + rank)

    for rank, row in enumerate(keyword_rows, start=1):
        chunk_id = int(row["id"])
        entry = fused.setdefault(chunk_id, _base_row(row))
        entry["bm25_score"] = float(row.get("bm25_score") or 0.0)
        entry["rrf_score"] += 1.0 / (RRF_K + rank)

    return list(fused.values())


def _base_row(row: dict) -> dict:
    return {
        "id": int(row["id"]),
        "filename": row.get("filename") or "",
        "page_number": int(row.get("page_number") or 0),
        "section_header": row.get("section_header") or "",
        "content": row.get("content") or "",
        "vector_score": 0.0,
        "bm25_score": 0.0,
        "rrf_score": 0.0,
    }
