"""FlashRank-based reranking for hybrid-retrieved chunks.

FlashRank/onnxruntime are imported lazily to avoid Windows C-extension crashes at
module import time (see startup import safety).
"""

from __future__ import annotations

import os
import sys
from threading import Lock
from typing import Any

from src.core.logging import get_logger
from src.rag.schemas import RetrievedChunk

logger = get_logger(__name__)

_ranker: Any | None = None
_ranker_lock = Lock()
_ranker_disabled_reason: str | None = None


def _disable_reason() -> str | None:
    global _ranker_disabled_reason
    if _ranker_disabled_reason:
        return _ranker_disabled_reason
    # ONNXRuntime has caused native access violations on some Windows setups.
    if sys.platform == "win32" and os.getenv("OPSFLOW_ENABLE_FLASHRANK", "").lower() not in {"1", "true", "yes"}:
        _ranker_disabled_reason = "disabled_on_windows"
    return _ranker_disabled_reason


def _get_ranker() -> Any:
    """Lazily initialize a singleton FlashRank model (fast startup)."""
    global _ranker
    reason = _disable_reason()
    if reason:
        raise RuntimeError(f"FlashRank reranker unavailable: {reason}")
    if _ranker is None:
        with _ranker_lock:
            if _ranker is None:
                try:
                    from flashrank import Ranker  # lazy import (onnxruntime C extension)
                except Exception as exc:
                    raise RuntimeError(
                        "FlashRank/onnxruntime failed to load. Reranking is unavailable in this environment."
                    ) from exc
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

    reason = _disable_reason()
    if reason:
        logger.warning("rag.reranker.unavailable_fallback", reason=reason)
        return chunks[:top_n]

    try:
        from flashrank import RerankRequest  # lazy import
        ranker = _get_ranker()
    except Exception:
        logger.warning("rag.reranker.unavailable_fallback", reason="flashrank_load_failed")
        # Safe fallback: preserve hybrid/RRF ordering.
        return chunks[:top_n]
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

    try:
        results = ranker.rerank(RerankRequest(query=query, passages=passages))
    except Exception as exc:
        logger.warning("rag.reranker.rerank_failed_fallback", error=str(exc))
        return chunks[:top_n]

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
    return reranked if reranked else chunks[:top_n]
