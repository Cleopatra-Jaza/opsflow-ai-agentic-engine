"""RAG API routes: upload, demo-policy ingestion, and hybrid search."""

from __future__ import annotations

import time
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.database import get_db_session
from src.rag.hybrid_search import hybrid_retrieve
from src.rag.ingestion import ingest_pdf_document
from src.rag.reranker import rerank_chunks
from src.rag.schemas import IngestionResponse, RetrievedChunk

router = APIRouter(prefix="/api/v1/rag", tags=["rag"])

# backend/src/api/rag_routes.py -> repo root is parents[3]
REPO_ROOT = Path(__file__).resolve().parents[3]
DEMO_POLICY_PATH = REPO_ROOT / "backend" / "data" / "sample_docs" / "Enterprise_Refund_and_SLA_Policy.pdf"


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
) -> IngestionResponse:
    """Load and ingest the bundled Enterprise Refund & SLA Policy PDF."""
    if not DEMO_POLICY_PATH.exists():
        raise HTTPException(
            status_code=404,
            detail=(
                f"Demo policy PDF not found at {DEMO_POLICY_PATH}. "
                "Run backend/scripts/generate_sample_policy.py first."
            ),
        )

    payload = DEMO_POLICY_PATH.read_bytes()
    try:
        return await ingest_pdf_document(
            session=session,
            file_bytes=payload,
            filename=DEMO_POLICY_PATH.name,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Demo ingestion failed: {exc}") from exc


@router.post("/search", response_model=SearchResponse)
async def search_rag(
    request: SearchRequest,
    session: AsyncSession = Depends(get_db_session),
) -> SearchResponse:
    """Run hybrid retrieval + FlashRank reranking and return cited chunks."""
    started = time.perf_counter()
    try:
        candidates = await hybrid_retrieve(session=session, query=request.query, top_k=request.top_k)
        ranked = rerank_chunks(query=request.query, chunks=candidates, top_n=request.top_n)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Search failed: {exc}") from exc

    latency_ms = (time.perf_counter() - started) * 1000
    return SearchResponse(
        query=request.query,
        latency_ms=round(latency_ms, 2),
        total_candidates=len(candidates),
        results=ranked,
    )
