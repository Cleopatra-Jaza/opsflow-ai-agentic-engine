"""Hybrid retrieval: pgvector cosine similarity + PostgreSQL full-text BM25/ts_rank.

Results are fused with Reciprocal Rank Fusion (RRF) for robust ranking.
"""

from __future__ import annotations

import asyncio
from typing import Any

from langchain_google_genai import GoogleGenerativeAIEmbeddings
from sqlalchemy import bindparam, text
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import get_settings
from src.core.logging import get_logger
from src.core.retry import call_with_retry
from src.rag.schemas import RetrievedChunk

logger = get_logger(__name__)

RRF_K = 60


def _rrf_fuse(
    *,
    vector_rows: list[dict[str, Any]],
    keyword_rows: list[dict[str, Any]],
    k: int = RRF_K,
) -> list[dict[str, Any]]:
    """Fuse vector and keyword retrieval rows using Reciprocal Rank Fusion."""
    fused: dict[int, dict[str, Any]] = {}

    def ensure(row: dict[str, Any]) -> dict[str, Any]:
        row_id = int(row["id"])
        if row_id not in fused:
            fused[row_id] = {
                "id": row_id,
                "filename": row.get("filename", ""),
                "page_number": row.get("page_number"),
                "section_header": row.get("section_header", ""),
                "content": row.get("content", ""),
                "vector_score": float(row.get("vector_score") or 0.0),
                "bm25_score": float(row.get("bm25_score") or 0.0),
                "rrf_score": 0.0,
            }
        else:
            item = fused[row_id]
            for key in ("filename", "page_number", "section_header", "content"):
                if not item.get(key) and row.get(key):
                    item[key] = row.get(key)
            if row.get("vector_score") is not None:
                item["vector_score"] = float(row.get("vector_score") or 0.0)
            if row.get("bm25_score") is not None:
                item["bm25_score"] = float(row.get("bm25_score") or 0.0)
        return fused[row_id]

    for rank, row in enumerate(vector_rows, start=1):
        item = ensure(row)
        item["rrf_score"] += 1.0 / (k + rank)
        item["vector_score"] = float(row.get("vector_score") or 0.0)

    for rank, row in enumerate(keyword_rows, start=1):
        item = ensure(row)
        item["rrf_score"] += 1.0 / (k + rank)
        item["bm25_score"] = float(row.get("bm25_score") or 0.0)

    return sorted(fused.values(), key=lambda r: r["rrf_score"], reverse=True)


async def hybrid_retrieve(
    session: AsyncSession,
    query: str,
    top_k: int = 12,
    tenant_id: str | None = None,
) -> list[RetrievedChunk]:
    """Retrieve top candidates using vector + lexical search fused by RRF.

    Uses FULL OUTER JOIN so semantic vector matches are returned even when
    lexical tsquery stemming does not match (and vice versa).
    """
    settings = get_settings()
    from src.core.security import DEFAULT_TENANT_ID, get_current_tenant_id
    resolved_tenant_id = (tenant_id or get_current_tenant_id() or DEFAULT_TENANT_ID).strip() or DEFAULT_TENANT_ID
    embed_kwargs: dict[str, object] = {
        "model": settings.embedding_model,
        "google_api_key": settings.google_api_key,
    }
    if settings.embedding_dimensions and "gemini-embedding-001" in settings.embedding_model:
        embed_kwargs["output_dimensionality"] = int(settings.embedding_dimensions)
    embeddings = GoogleGenerativeAIEmbeddings(**embed_kwargs)
    query_embedding = list((await asyncio.to_thread(call_with_retry, embeddings.embed_query, query))[:768])

    # FULL OUTER JOIN: vector hits are preserved even when keyword CTE is empty.
    stmt = text(
        """
        WITH vector AS (
            SELECT
                id,
                filename,
                page_number,
                section_header,
                content,
                1 - (embedding <=> CAST(:query_embedding AS vector)) AS vector_score,
                ROW_NUMBER() OVER (ORDER BY embedding <=> CAST(:query_embedding AS vector)) AS vrank
            FROM document_chunks
            WHERE tenant_id = :tenant_id
              AND embedding IS NOT NULL
            ORDER BY embedding <=> CAST(:query_embedding AS vector)
            LIMIT :limit
        ),
        keyword AS (
            SELECT
                id,
                filename,
                page_number,
                section_header,
                content,
                ts_rank_cd(search_vector, websearch_to_tsquery('english', :query)) AS bm25_score,
                ROW_NUMBER() OVER (
                    ORDER BY ts_rank_cd(search_vector, websearch_to_tsquery('english', :query)) DESC NULLS LAST
                ) AS krank
            FROM document_chunks
            WHERE tenant_id = :tenant_id
              AND search_vector @@ websearch_to_tsquery('english', :query)
            ORDER BY bm25_score DESC NULLS LAST
            LIMIT :limit
        )
        SELECT
            COALESCE(v.id, k.id) AS id,
            COALESCE(v.filename, k.filename) AS filename,
            COALESCE(v.page_number, k.page_number) AS page_number,
            COALESCE(v.section_header, k.section_header) AS section_header,
            COALESCE(v.content, k.content) AS content,
            COALESCE(v.vector_score, 0.0) AS vector_score,
            COALESCE(k.bm25_score, 0.0) AS bm25_score,
            (COALESCE(1.0 / (:rrf_k + v.vrank), 0.0) + COALESCE(1.0 / (:rrf_k + k.krank), 0.0)) AS rrf_score
        FROM vector v
        FULL OUTER JOIN keyword k ON v.id = k.id
        ORDER BY rrf_score DESC
        LIMIT :limit
        """
    ).bindparams(bindparam("query_embedding"))

    result = await session.execute(
        stmt,
        {
            "query_embedding": str(query_embedding),
            "query": query,
            "limit": top_k,
            "rrf_k": RRF_K,
            "tenant_id": resolved_tenant_id,
        },
    )
    rows = [dict(row) for row in result.mappings().all()]

    results: list[RetrievedChunk] = []
    for row in rows:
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
        fused_results=len(results),
        top_k=top_k,
        tenant_id=resolved_tenant_id,
    )
    return results



