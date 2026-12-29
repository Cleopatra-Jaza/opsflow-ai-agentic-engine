"""FastAPI route definitions.

Routes are kept thin: validate input, call services/agent, return schemas.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.schemas import ChatRequest, ChatResponse, HealthResponse, IngestRequest, IngestResponse
from src.core.database import get_db_session

router = APIRouter()


@router.get("/health", response_model=HealthResponse, tags=["system"])
async def health_check(session: AsyncSession = Depends(get_db_session)) -> HealthResponse:
    """Liveness/readiness probe. Verifies the API can reach the database."""
    await session.execute(text("SELECT 1"))
    return HealthResponse(status="ok", database="ok")


@router.post("/v1/chat", response_model=ChatResponse, tags=["chat"])
async def chat(request: ChatRequest) -> ChatResponse:
    """Run the agent for a user message and return the final response.

    Production wiring: invoke the compiled LangGraph with a thread_id/session_id,
    stream tokens via SSE when `stream=true`, and persist checkpoints.
    """
    # Placeholder: the agent graph is wired in the application lifespan.
    return ChatResponse(
        session_id=request.session_id,
        message="Agent runtime not yet wired. See src/agent/graph.py.",
        evidence=[],
    )


@router.post(
    "/v1/documents/ingest",
    response_model=IngestResponse,
    status_code=status.HTTP_202_ACCEPTED,
    tags=["rag"],
)
async def ingest_documents(request: IngestRequest) -> IngestResponse:
    """Ingest documents from a local path into the vector index.

    Production wiring: enqueue/background the ingestion job and return a job ID.
    """
    return IngestResponse(documents_ingested=0, chunks_indexed=0, collection=request.collection)
