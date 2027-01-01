"""Celery tasks for persistent PDF RAG ingestion."""

from __future__ import annotations

import asyncio
from pathlib import Path

from src.core.database import AsyncSessionLocal, DocumentIngestion
from src.core.logging import get_logger
from src.rag.ingestion import ingest_pdf_document
from src.worker.celery_app import app

logger = get_logger(__name__)


async def _run_ingestion(document_id: int, file_path: str, tenant_id: str) -> None:
    pdf_path = Path(file_path)
    if not await asyncio.to_thread(pdf_path.exists):
        raise FileNotFoundError(f"Uploaded PDF not found at {pdf_path}")

    payload = await asyncio.to_thread(pdf_path.read_bytes)
    filename = pdf_path.name

    async with AsyncSessionLocal() as session:
        doc = await session.get(DocumentIngestion, document_id)
        if doc is None:
            logger.warning(
                "worker.ingest.document_missing",
                document_id=document_id,
                tenant_id=tenant_id,
            )
            return
        try:
            result = await ingest_pdf_document(
                session=session,
                file_bytes=payload,
                filename=filename,
                tenant_id=tenant_id,
            )
            doc.status = "ready"
            doc.total_pages = int(result.total_pages)
            doc.total_chunks = int(result.total_chunks)
            doc.error_message = None
            await session.commit()
            logger.info(
                "worker.ingest.completed",
                document_id=document_id,
                tenant_id=tenant_id,
                chunks=int(result.total_chunks),
            )
        except Exception as exc:  # noqa: BLE001
            logger.exception(
                "worker.ingest.failed",
                document_id=document_id,
                tenant_id=tenant_id,
            )
            await session.rollback()
            try:
                doc = await session.get(DocumentIngestion, document_id)
                if doc is not None:
                    doc.status = "failed"
                    doc.error_message = str(exc)[:1000]
                    await session.commit()
            except Exception:  # noqa: BLE001
                logger.exception("worker.ingest.status_update_failed", document_id=document_id)
            raise


@app.task(
    bind=True,
    name="opsflow.ingest_pdf_document",
    acks_late=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
    retry_kwargs={"max_retries": 3},
)
def ingest_pdf_document_task(self, document_id: str, file_path: str, tenant_id: str) -> None:  # noqa: ARG001
    """Run async PDF ingestion/indexing and update DocumentIngestion status in Postgres."""
    asyncio.run(_run_ingestion(int(document_id), file_path, tenant_id))
