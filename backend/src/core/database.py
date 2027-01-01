"""Async SQLAlchemy engine, session factory, and ORM models.

Provides:
- `engine` / `AsyncSessionLocal`: async database access primitives.
- ORM models for CRM, RAG document chunks, and audit logging.
- `init_models()`: idempotent startup helper that ensures extensions/tables exist.
"""

from __future__ import annotations

from collections.abc import AsyncGenerator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from src.core.config import get_settings
from src.core.models import (
    AuditLog,
    Base,
    Customer,
    DocumentChunk,
    DocumentIngestion,
    Order,
    TenantBudget,
)

settings = get_settings()

# Async engine and session factory used across the application.
engine: AsyncEngine = create_async_engine(
    settings.database_url,
    pool_pre_ping=True,
    echo=settings.environment == "development",
)

AsyncSessionLocal: async_sessionmaker[AsyncSession] = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency that yields a transactional database session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def init_models() -> None:
    """Ensure required PostgreSQL extensions and ORM tables exist.

    Safe to call at startup. For production schema evolution use migrations;
    this helper provides a reliable bootstrap for local/dev and test environments.
    """
    async with engine.begin() as conn:
        # Required for the Vector column type.
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.create_all)
        # Reconcile schema for existing local DBs.
        await conn.execute(
            text(
                """
                DO $$
                BEGIN
                    IF EXISTS (
                        SELECT 1
                        FROM information_schema.columns
                        WHERE table_name = 'document_chunks' AND column_name = 'embedding'
                    ) THEN
                        -- If existing embedding column is not vector(768), rebuild document_chunks.
                        -- Data is re-ingestible; this keeps local startup reliable.
                        IF EXISTS (
                            SELECT 1
                            FROM pg_attribute a
                            JOIN pg_class t ON a.attrelid = t.oid
                            JOIN pg_type ty ON a.atttypid = ty.oid
                            WHERE t.relname = 'document_chunks'
                              AND a.attname = 'embedding'
                              AND ty.typname = 'vector'
                              AND a.atttypmod <> 768 + 8
                        ) THEN
                            DROP TABLE IF EXISTS document_chunks CASCADE;
                        END IF;
                    END IF;

                    -- Multi-tenant columns (idempotent for existing local DBs).
                    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'customers') THEN
                        ALTER TABLE customers ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(64) NOT NULL DEFAULT 'default-org';
                        CREATE INDEX IF NOT EXISTS ix_customers_tenant_id ON customers (tenant_id);
                        -- replace legacy global unique email with tenant-scoped unique when possible
                        DO $inner$
                        BEGIN
                            IF EXISTS (
                                SELECT 1 FROM pg_constraint c
                                JOIN pg_class t ON c.conrelid = t.oid
                                WHERE t.relname = 'customers' AND c.conname = 'customers_email_key'
                            ) THEN
                                ALTER TABLE customers DROP CONSTRAINT customers_email_key;
                            END IF;
                        END $inner$;
                        CREATE UNIQUE INDEX IF NOT EXISTS ix_customers_tenant_email ON customers (tenant_id, email);
                    END IF;
                    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'orders') THEN
                        ALTER TABLE orders ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(64) NOT NULL DEFAULT 'default-org';
                        CREATE INDEX IF NOT EXISTS ix_orders_tenant_id ON orders (tenant_id);
                    END IF;
                    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'document_chunks') THEN
                        ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(64) NOT NULL DEFAULT 'default-org';
                        CREATE INDEX IF NOT EXISTS ix_document_chunks_tenant_id ON document_chunks (tenant_id);
                        CREATE INDEX IF NOT EXISTS ix_document_chunks_tenant_filename ON document_chunks (tenant_id, filename);
                    END IF;
                    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'audit_logs') THEN
                        ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(64) NOT NULL DEFAULT 'default-org';
                        CREATE INDEX IF NOT EXISTS ix_audit_logs_tenant_id ON audit_logs (tenant_id);
                    END IF;
                    -- document_ingestions is created by create_all; ensure tenant index exists when precreated
                    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'document_ingestions') THEN
                        ALTER TABLE document_ingestions ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(64) NOT NULL DEFAULT 'default-org';
                        CREATE INDEX IF NOT EXISTS ix_document_ingestions_tenant_id ON document_ingestions (tenant_id);
                    END IF;
                END $$;
                """
            )
        )
        await conn.run_sync(Base.metadata.create_all)


async def dispose_engine() -> None:
    """Dispose the engine (used on shutdown/tests)."""
    await engine.dispose()


__all__ = [
    "engine",
    "AsyncSessionLocal",
    "Base",
    "Customer",
    "Order",
    "DocumentChunk",
    "DocumentIngestion",
    "AuditLog",
    "TenantBudget",
    "get_db_session",
    "init_models",
    "dispose_engine",
]




