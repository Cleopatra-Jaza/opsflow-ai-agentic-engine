"""FastAPI application entry point.

Creates the app, configures logging/middleware, and manages service lifecycles
(database, Redis, LangGraph checkpointer/graph) via the lifespan context.
"""

from __future__ import annotations

import asyncio
import sys

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from src.agent.checkpointer import close_checkpointer, init_checkpointer
from src.agent.graph import build_graph, set_graph
from src.api.agent_routes import integrations_router
from src.api.agent_routes import router as agent_router
from src.api.audit_routes import router as audit_router
from src.api.auth import router as auth_router
from src.api.crm_routes import router as crm_router
from src.api.rag_routes import router as rag_router
from src.api.tenant_routes import router as tenant_router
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

    logger.info("db.init_models.start")
    try:
        await asyncio.wait_for(init_models(), timeout=20)
        logger.info("db.init_models.completed")
    except Exception:
        # Keep API bootable even if DB is slow/unavailable at boot.
        logger.exception("db.init_models.failed")

    logger.info("redis.init.start")
    try:
        await init_redis()
        logger.info("redis.init.completed")
    except Exception:
        # Redis is optional for local boot; health endpoint will report status.
        logger.warning("redis.init.failed")

    # Initialize LangGraph checkpointer and compile graph.
    logger.info("agent.init.start")
    try:
        checkpointer = await asyncio.wait_for(init_checkpointer(), timeout=20)
        set_graph(build_graph(checkpointer=checkpointer))
        logger.info("agent.graph.ready")
    except Exception:
        # Keep API bootable for non-agent endpoints; agent routes will report not-ready.
        logger.exception("agent.init_failed")

    logger.info("app.startup.complete")
    yield

    await close_checkpointer()
    await close_redis()
    await dispose_engine()
    logger.info("app.shutdown")


def create_app() -> FastAPI:
    """Application factory."""
    get_settings()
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
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*", "Authorization", "Content-Type"],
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

    app.include_router(auth_router)
    app.include_router(rag_router)
    app.include_router(agent_router)
    app.include_router(integrations_router)
    app.include_router(crm_router)
    app.include_router(audit_router)
    app.include_router(tenant_router)
    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    uvicorn.run("src.main:app", host="0.0.0.0", port=8000, loop="asyncio")


