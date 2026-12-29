"""FlashRank-based reranking for hybrid-retrieved chunks."""

from __future__ import annotations

from threading import Lock
from typing import Optional

from flashrank import Ranker, RerankRequest

from src.core.logging import get_logger
from src.rag.schemas import RetrievedChunk

logger = get_logger(__name__)

_ranker: Ranker | None = None
_ranker_lock = Lock()


def _get_ranker() -> Ranker:
    """Lazily initialize a singleton FlashRank model (fast startup)."""
    global _ranker
    if _ranker is None:
        with _ranker_lock:
            if _ranker is None:
                _ranker = Ranker(model_name="ms-marco-TinyBERT-L-2-v2", cache_dir="/tmp/flashrank")
                logger.info("rag.reranker.model_loaded", model="ms-marco-TinyBERT-L-2-v2")
    return _ranker


def rerank_chunks(
    query: str,
    chunks: list[RetrievedChunk],
    top_n: int = 4,
) -> list[RetrievedChunk]:
    """Rerank hybrid candidates with FlashRank and return top_n results."""
    if not chunks:
        return []
    if top_n <= 0:
        return []

    ranker = _get_ranker()
    passages = [
        {
            "id": chunk.id,
            "text": chunk.content,
            "meta": {
                "filename": chunk.filename,
                "page_number": chunk.page_number,
                "section_header": chunk.section_header,
                "citation": chunk.citation,
                "vector_score": chunk.vector_score,
                "bm25_score": chunk.bm25_score,
                "rrf_score": chunk.rrf_score,
            },
        }
        for chunk in chunks
    ]

    results = ranker.rerank(RerankRequest(query=query, passages=passages))
    by_id = {chunk.id: chunk for chunk in chunks}

    reranked: list[RetrievedChunk] = []
    for item in results[:top_n]:
        original = by_id.get(int(item["id"]))
        if original is None:
            continue
        reranked.append(
            original.model_copy(update={"rerank_score": float(item.get("score", 0.0))})
        )

    logger.info(
        "rag.rerank.completed",
        query_length=len(query),
        input_chunks=len(chunks),
        output_chunks=len(reranked),
    )
    return reranked
