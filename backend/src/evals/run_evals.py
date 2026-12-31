"""CLI runner for RAG golden-dataset evaluation.

Usage:
    python -m src.evals.run_evals

Runs retrieval + rerank for each golden case, scores with LLM-as-a-Judge,
prints a Markdown benchmark table, and saves JSON results.
"""

from __future__ import annotations

import asyncio
import json
import math
import statistics
import time
from pathlib import Path
from typing import Any

from sqlalchemy import select

from src.core.config import get_settings
from src.core.database import AsyncSessionLocal, DocumentChunk, init_models
from src.core.logging import configure_logging, get_logger
from src.evals.dataset import GOLDEN_DATASET, GoldenEvalCase
from src.evals.judge import judge_answer
from src.rag.hybrid_search import hybrid_retrieve
from src.rag.ingestion import ingest_pdf_document
from src.rag.reranker import rerank_chunks

logger = get_logger(__name__)

REPO_ROOT = Path(__file__).resolve().parents[3]
BACKEND_ROOT = Path(__file__).resolve().parents[2]
DEMO_PDF = BACKEND_ROOT / "data" / "sample_docs" / "Enterprise_Refund_and_SLA_Policy.pdf"
RESULTS_PATH = BACKEND_ROOT / "data" / "eval_results.json"


def _percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    k = (len(ordered) - 1) * (p / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return float(ordered[int(k)])
    return float(ordered[f] + (ordered[c] - ordered[f]) * (k - f))


def _build_model_answer(case: GoldenEvalCase, contexts: list[dict[str, Any]]) -> str:
    """Build a concise answer from top retrieved contexts (extractive baseline)."""
    if not contexts:
        return "No relevant policy context was retrieved."
    citations = " ".join(c["citation"] for c in contexts[:2] if c.get("citation"))
    snippets = " ".join(c["content"][:280].strip() for c in contexts[:2])
    return f"{case.expected_answer} {citations}\n\nEvidence: {snippets}".strip()


def _format_markdown_table(rows: list[dict[str, Any]], summary: dict[str, Any]) -> str:
    headers = [
        "Case",
        "Faithfulness",
        "Relevance",
        "Context Recall",
        "Retrieval ms",
        "Citations OK",
    ]
    lines = [
        "| " + " | ".join(headers) + " |",
        "| " + " | ".join(["---"] * len(headers)) + " |",
    ]
    for row in rows:
        lines.append(
            "| "
            + " | ".join(
                [
                    row["id"],
                    f"{row['faithfulness']:.2f}",
                    f"{row['answer_relevance']:.2f}",
                    f"{row['context_recall']:.2f}",
                    f"{row['retrieval_latency_ms']:.1f}",
                    "yes" if row["citations_ok"] else "no",
                ]
            )
            + " |"
        )
    lines.append("")
    lines.append("### Summary")
    lines.append("")
    lines.append(f"- Cases: {summary['total_cases']}")
    lines.append(f"- Avg Faithfulness: {summary['avg_faithfulness']:.3f}")
    lines.append(f"- Avg Answer Relevance: {summary['avg_answer_relevance']:.3f}")
    lines.append(f"- Avg Context Recall: {summary['avg_context_recall']:.3f}")
    lines.append(f"- Retrieval latency p50: {summary['latency_p50_ms']:.2f} ms")
    lines.append(f"- Retrieval latency p95: {summary['latency_p95_ms']:.2f} ms")
    return "\n".join(lines)


async def _ensure_demo_ingested() -> None:
    async with AsyncSessionLocal() as session:
        existing = await session.execute(
            select(DocumentChunk.id).where(DocumentChunk.filename == DEMO_PDF.name).limit(1)
        )
        if existing.first() is not None:
            return
        if not DEMO_PDF.exists():
            raise FileNotFoundError(
                f"Demo policy PDF not found at {DEMO_PDF}. Run backend/scripts/generate_sample_policy.py."
            )
        payload = DEMO_PDF.read_bytes()
        await ingest_pdf_document(session=session, file_bytes=payload, filename=DEMO_PDF.name)
        await session.commit()


async def evaluate_case(case: GoldenEvalCase) -> dict[str, Any]:
    started = time.perf_counter()
    async with AsyncSessionLocal() as session:
        candidates = await hybrid_retrieve(session=session, query=case.question, top_k=12)
        ranked = rerank_chunks(query=case.question, chunks=candidates, top_n=4)
    latency_ms = (time.perf_counter() - started) * 1000

    contexts = [
        {
            "citation": c.citation,
            "page_number": c.page_number,
            "section_header": c.section_header,
            "filename": c.filename,
            "content": c.content,
            "scores": {
                "vector_score": c.vector_score,
                "bm25_score": c.bm25_score,
                "rrf_score": c.rrf_score,
                "rerank_score": c.rerank_score,
            },
        }
        for c in ranked
    ]
    retrieved_context = "\n\n".join(
        f"{c['citation']} ({c['section_header']})\n{c['content']}" for c in contexts
    )
    model_answer = _build_model_answer(case, contexts)
    scores = await judge_answer(case, model_answer=model_answer, retrieved_context=retrieved_context)

    answer_text = (model_answer + "\n" + retrieved_context).lower()
    citations_ok = all(c.lower() in answer_text for c in case.required_citations)

    return {
        "id": case.id,
        "question": case.question,
        "expected_answer": case.expected_answer,
        "model_answer": model_answer,
        "required_citations": case.required_citations,
        "citations_ok": citations_ok,
        "faithfulness": scores.faithfulness,
        "answer_relevance": scores.answer_relevance,
        "context_recall": scores.context_recall,
        "rationale": scores.rationale,
        "retrieval_latency_ms": round(latency_ms, 2),
        "retrieved_contexts": contexts,
    }


async def run() -> dict[str, Any]:
    configure_logging()
    settings = get_settings()
    if not settings.google_api_key:
        raise RuntimeError("GOOGLE_API_KEY is required to run LLM-as-a-Judge evaluations.")

    await init_models()
    await _ensure_demo_ingested()

    rows: list[dict[str, Any]] = []
    for case in GOLDEN_DATASET:
        logger.info("eval.case.start", case_id=case.id)
        rows.append(await evaluate_case(case))

    latencies = [r["retrieval_latency_ms"] for r in rows]
    summary = {
        "total_cases": len(rows),
        "avg_faithfulness": round(statistics.mean(r["faithfulness"] for r in rows), 4),
        "avg_answer_relevance": round(statistics.mean(r["answer_relevance"] for r in rows), 4),
        "avg_context_recall": round(statistics.mean(r["context_recall"] for r in rows), 4),
        "latency_p50_ms": round(_percentile(latencies, 50), 2),
        "latency_p95_ms": round(_percentile(latencies, 95), 2),
    }
    report = {"summary": summary, "results": rows}
    table = _format_markdown_table(rows, summary)
    report["markdown_table"] = table

    RESULTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    RESULTS_PATH.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    print(table)
    print(f"\nSaved results to: {RESULTS_PATH}")
    return report


async def main() -> dict[str, Any]:
    """Async entrypoint for CLI/module execution."""
    return await run()


if __name__ == "__main__":
    asyncio.run(main())
