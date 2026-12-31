"""RAG API routes: upload, demo-policy ingestion, and hybrid search."""

from __future__ import annotations

import time
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from src.agent.guardrails import ensure_safe_text
from src.core.database import get_db_session
from src.core.logging import get_logger
from src.core.security import get_user_role
from src.rag.hybrid_search import hybrid_retrieve
from src.rag.ingestion import ingest_pdf_document
from src.rag.reranker import rerank_chunks
from src.rag.schemas import IngestionResponse, RetrievedChunk

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/rag", tags=["rag"])

# Dynamic path resolution (works in repo checkout and Docker image layout).
# rag_routes.py -> api/ -> src/ -> backend/
BACKEND_ROOT = Path(__file__).resolve().parents[2]
DEMO_POLICY_FILENAME = "Enterprise_Refund_and_SLA_Policy.pdf"
DEMO_POLICY_PATH = BACKEND_ROOT / "data" / "sample_docs" / DEMO_POLICY_FILENAME


def _resolve_demo_policy_path() -> Path:
    """Return demo PDF path, generating it on-demand if missing."""
    if DEMO_POLICY_PATH.exists():
        return DEMO_POLICY_PATH

    try:
        from scripts.generate_sample_policy import generate_pdf

        generated = generate_pdf(DEMO_POLICY_PATH)
        logger.info("rag.demo_policy.generated", path=str(generated))
        return generated
    except Exception:
        # Fallback for environments where `scripts` is not importable as a package.
        try:
            import subprocess
            import sys

            script = BACKEND_ROOT / "scripts" / "generate_sample_policy.py"
            result = subprocess.run(
                [sys.executable, str(script)],
                check=True,
                cwd=str(BACKEND_ROOT),
                capture_output=True,
                text=True,
            )
            if DEMO_POLICY_PATH.exists():
                logger.info("rag.demo_policy.generated_subprocess", path=str(DEMO_POLICY_PATH), stdout=(result.stdout or "").strip())
                return DEMO_POLICY_PATH
        except Exception as exc:
            logger.warning("rag.demo_policy.generate_failed", error=str(exc), path=str(DEMO_POLICY_PATH))
    return DEMO_POLICY_PATH


class SearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=4000)
    top_k: int = Field(default=12, ge=1, le=50)
    top_n: int = Field(default=4, ge=1, le=20)


class SearchResponse(BaseModel):
    query: str
    latency_ms: float
    total_candidates: int
    results: list[RetrievedChunk]


@router.post("/upload", response_model=IngestionResponse)
async def upload_pdf(
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_db_session),
    _role: str = Depends(get_user_role),
) -> IngestionResponse:
    """Upload and ingest a PDF document into the RAG index."""
    filename = (file.filename or "").strip()
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")

    payload = await file.read()
    if not payload:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    try:
        return await ingest_pdf_document(session=session, file_bytes=payload, filename=filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Ingestion failed: {exc}") from exc


@router.post("/load-demo-policy", response_model=IngestionResponse)
async def load_demo_policy(
    session: AsyncSession = Depends(get_db_session),
    _role: str = Depends(get_user_role),
) -> IngestionResponse:
    """Load and ingest the bundled Enterprise Refund & SLA Policy PDF."""
    demo_path = _resolve_demo_policy_path()
    if not demo_path.exists():
        raise HTTPException(
            status_code=404,
            detail=(
                f"Demo policy PDF not found at {demo_path}. "
                "Run backend/scripts/generate_sample_policy.py first."
            ),
        )

    payload = demo_path.read_bytes()
    try:
        return await ingest_pdf_document(
            session=session,
            file_bytes=payload,
            filename=demo_path.name,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Demo ingestion failed: {exc}") from exc


@router.post("/search", response_model=SearchResponse)
async def search_rag(
    request: SearchRequest,
    session: AsyncSession = Depends(get_db_session),
    _role: str = Depends(get_user_role),
) -> SearchResponse:
    """Run hybrid retrieval + FlashRank reranking and return cited chunks."""
    started = time.perf_counter()
    try:
        ensure_safe_text(request.query, source="search_query")
        candidates = await hybrid_retrieve(session=session, query=request.query, top_k=request.top_k)
        ranked = rerank_chunks(query=request.query, chunks=candidates, top_n=request.top_n)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Search failed: {exc}") from exc

    latency_ms = (time.perf_counter() - started) * 1000
    return SearchResponse(
        query=request.query,
        latency_ms=round(latency_ms, 2),
        total_candidates=len(candidates),
        results=ranked,
    )
