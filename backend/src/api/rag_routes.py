"""RAG API routes: upload, demo-policy ingestion, and hybrid search."""

from __future__ import annotations

import os
import tempfile
import time
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import delete, desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.agent.guardrails import ensure_safe_text
from src.core.auth import CurrentUser, get_current_user
from src.core.config import get_settings
from src.core.database import AsyncSessionLocal, DocumentChunk, DocumentIngestion, get_db_session
from src.core.logging import get_logger
from src.rag.hybrid_search import hybrid_retrieve
from src.rag.ingestion import ingest_pdf_document
from src.rag.reranker import rerank_chunks
from src.rag.schemas import DocumentIngestionStatus, IngestionResponse, RetrievedChunk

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


async def _process_document_ingestion(document_id: int, payload: bytes, filename: str, tenant_id: str) -> None:
    """Background worker: parse/chunk/embed/index a PDF and update status."""
    async with AsyncSessionLocal() as session:
        doc = await session.get(DocumentIngestion, document_id)
        if doc is None:
            return
        try:
            result = await ingest_pdf_document(session=session, file_bytes=payload, filename=filename, tenant_id=tenant_id)
            doc.status = "ready"
            doc.total_pages = int(result.total_pages)
            doc.total_chunks = int(result.total_chunks)
            doc.error_message = None
            await session.commit()
        except Exception as exc:
            logger.exception("rag.upload.background_failed", document_id=document_id, filename=filename, tenant_id=tenant_id)
            # fresh session-safe update best effort
            try:
                await session.rollback()
                doc = await session.get(DocumentIngestion, document_id)
                if doc is not None:
                    doc.status = "failed"
                    doc.error_message = str(exc)[:1000]
                    await session.commit()
            except Exception:
                logger.exception("rag.upload.background_status_update_failed", document_id=document_id)


def _get_upload_dir() -> Path:
    """Resolve the shared uploads directory (Docker volume /app/uploads, with a local fallback)."""
    configured = os.environ.get("UPLOAD_DIR") or get_settings().upload_dir
    candidate = Path(configured)
    try:
        candidate.mkdir(parents=True, exist_ok=True)
        probe = candidate / ".write_test"
        probe.write_bytes(b"")
        probe.unlink(missing_ok=True)
        return candidate
    except OSError:
        fallback = Path(tempfile.gettempdir()) / "opsflow_uploads"
        fallback.mkdir(parents=True, exist_ok=True)
        logger.warning("rag.upload_dir.fallback", configured=configured, fallback=str(fallback))
        return fallback


@router.post("/upload", response_model=IngestionResponse)
async def upload_pdf(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_db_session),
    current_user: CurrentUser = Depends(get_current_user),
) -> IngestionResponse:
    """Upload a PDF, persist it to the shared volume, and enqueue async Celery ingestion."""
    tenant_id = current_user.tenant_id
    filename = (file.filename or "").strip()
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")

    payload = await file.read()
    if not payload:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    doc = DocumentIngestion(
        tenant_id=tenant_id,
        filename=filename,
        status="processing",
        total_pages=0,
        total_chunks=0,
        error_message=None,
    )
    session.add(doc)
    await session.commit()
    await session.refresh(doc)

    upload_dir = _get_upload_dir()
    safe_name = Path(filename).name
    file_path = upload_dir / f"{doc.id}_{safe_name}"
    file_path.write_bytes(payload)

    try:
        from src.worker.tasks import ingest_pdf_document_task

        ingest_pdf_document_task.delay(str(doc.id), str(file_path), tenant_id)
    except Exception as exc:  # noqa: BLE001
        # Fallback keeps local/dev environments usable when Celery/Redis is unavailable.
        logger.warning(
            "rag.upload.celery_enqueue_failed",
            document_id=doc.id,
            tenant_id=tenant_id,
            error=str(exc),
        )
        background_tasks.add_task(_process_document_ingestion, doc.id, payload, filename, tenant_id)

    return IngestionResponse(
        filename=filename,
        total_pages=0,
        total_chunks=0,
        latency_ms=0.0,
        status="processing",
        document_id=doc.id,
    )


@router.get("/documents", response_model=list[DocumentIngestionStatus])
async def list_documents(
    session: AsyncSession = Depends(get_db_session),
    current_user: CurrentUser = Depends(get_current_user),
) -> list[DocumentIngestionStatus]:
    tenant_id = current_user.tenant_id
    rows = (
        await session.execute(
            select(DocumentIngestion)
            .where(DocumentIngestion.tenant_id == tenant_id)
            .order_by(desc(DocumentIngestion.updated_at), desc(DocumentIngestion.id))
            .limit(20)
        )
    ).scalars().all()
    return [
        DocumentIngestionStatus(
            id=r.id,
            filename=r.filename,
            status=r.status,
            total_pages=r.total_pages,
            total_chunks=r.total_chunks,
            chunk_count=r.total_chunks,
            error_message=r.error_message,
            created_at=r.created_at.isoformat() if r.created_at else None,
            updated_at=r.updated_at.isoformat() if r.updated_at else None,
        )
        for r in rows
    ]


@router.get("/documents/{document_id}", response_model=DocumentIngestionStatus)
async def get_document_status(
    document_id: int,
    session: AsyncSession = Depends(get_db_session),
    current_user: CurrentUser = Depends(get_current_user),
) -> DocumentIngestionStatus:
    tenant_id = current_user.tenant_id
    row = await session.get(DocumentIngestion, document_id)
    if row is None or row.tenant_id != tenant_id:
        raise HTTPException(status_code=404, detail="Document ingestion record not found.")
    return DocumentIngestionStatus(
        id=row.id,
        filename=row.filename,
        status=row.status,
        total_pages=row.total_pages,
        total_chunks=row.total_chunks,
        chunk_count=row.total_chunks,
        error_message=row.error_message,
        created_at=row.created_at.isoformat() if row.created_at else None,
        updated_at=row.updated_at.isoformat() if row.updated_at else None,
    )


@router.delete("/documents/{document_id}", status_code=204)
async def delete_document(
    document_id: int,
    session: AsyncSession = Depends(get_db_session),
    current_user: CurrentUser = Depends(get_current_user),
) -> None:
    """Delete a tenant's document record and its indexed chunks."""
    tenant_id = current_user.tenant_id
    doc = await session.get(DocumentIngestion, document_id)
    if doc is None or doc.tenant_id != tenant_id:
        raise HTTPException(status_code=404, detail="Document ingestion record not found.")

    filename = doc.filename
    await session.execute(
        delete(DocumentChunk).where(
            DocumentChunk.tenant_id == tenant_id,
            DocumentChunk.filename == filename,
        )
    )
    await session.delete(doc)
    await session.commit()


@router.post("/load-demo-policy", response_model=IngestionResponse)
async def load_demo_policy(
    session: AsyncSession = Depends(get_db_session),
    current_user: CurrentUser = Depends(get_current_user),
) -> IngestionResponse:
    """Load and ingest the bundled Enterprise Refund & SLA Policy PDF."""
    tenant_id = current_user.tenant_id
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
            tenant_id=tenant_id,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Demo ingestion failed: {exc}") from exc


@router.post("/search", response_model=SearchResponse)
async def search_rag(
    request: SearchRequest,
    session: AsyncSession = Depends(get_db_session),
    current_user: CurrentUser = Depends(get_current_user),
) -> SearchResponse:
    """Run hybrid retrieval + FlashRank reranking and return cited chunks."""
    tenant_id = current_user.tenant_id
    started = time.perf_counter()
    try:
        ensure_safe_text(request.query, source="search_query")
        candidates = await hybrid_retrieve(session=session, query=request.query, top_k=request.top_k, tenant_id=tenant_id)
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
