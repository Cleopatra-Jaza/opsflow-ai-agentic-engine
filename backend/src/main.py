"""FastAPI application entry point.

Creates the app, configures logging/middleware, and manages service lifecycles
(database, Redis, LangGraph checkpointer/graph) via the lifespan context.
"""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any, AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from src.agent.checkpointer import close_checkpointer, init_checkpointer
from src.agent.graph import build_graph, set_graph
from src.api.agent_routes import router as agent_router
from src.api.crm_routes import router as crm_router
from src.api.rag_routes import router as rag_router
from src.core.config import get_settings
from src.core.database import AsyncSessionLocal, dispose_engine, init_models
from src.core.logging import configure_logging, get_logger
from src.core.redis_client import close_redis, get_redis, init_redis


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Application lifespan: initialize and tear down shared resources."""
    configure_logging()
    logger = get_logger(__name__)
    settings = get_settings()
    logger.info("app.startup", environment=settings.environment)

    await init_models()
    try:
        await init_redis()
    except Exception:
        # Redis is optional for local boot; health endpoint will report status.
        logger.warning("redis.init_failed")

    # Initialize LangGraph Postgres checkpointer and compile graph.
    try:
        checkpointer = await init_checkpointer()
        set_graph(build_graph(checkpointer=checkpointer))
        logger.info("agent.graph.ready")
    except Exception:
        # Keep API bootable for non-agent endpoints; agent routes will report not-ready.
        logger.exception("agent.init_failed")

    yield

    await close_checkpointer()
    await close_redis()
    await dispose_engine()
    logger.info("app.shutdown")


def create_app() -> FastAPI:
    """Application factory."""
    settings = get_settings()
    app = FastAPI(
        title="OpsFlow AI Agentic Engine",
        description="Enterprise Agentic RAG & Autonomous Workflow Automation Platform.",
        version="0.1.0",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/v1/health", tags=["system"])
    async def health() -> dict[str, Any]:
        """Health probe verifying PostgreSQL and Redis connectivity."""
        db_ok = False
        redis_ok = False

        try:
            async with AsyncSessionLocal() as session:
                await session.execute(text("SELECT 1"))
            db_ok = True
        except Exception:
            db_ok = False

        try:
            redis_ok = await get_redis().ping()
        except Exception:
            redis_ok = False

        status = "ok" if (db_ok and redis_ok) else "degraded"
        return {
            "status": status,
            "postgres": "ok" if db_ok else "error",
            "redis": "ok" if redis_ok else "error",
        }

    app.include_router(rag_router)
    app.include_router(agent_router)
    app.include_router(crm_router)
    return app


app = create_app()
