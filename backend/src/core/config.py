"""Application configuration loaded from environment variables.

Uses pydantic-settings so configuration is validated at startup and can be
overridden via real environment variables or a local `.env` file.
"""

import os
from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Strongly-typed runtime configuration for the OpsFlow backend."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # --- Environment ---
    environment: Literal["development", "staging", "production", "test"] = "development"
    log_level: str = Field(default="INFO", description="Root log level (e.g. INFO, DEBUG).")
    allow_demo_login: bool = Field(
        default=True,
        description=(
            "Allow POST /api/v1/auth/demo-login. Must be False in production unless "
            "explicitly enabled for local environments."
        ),
    )

    # --- Google Gemini / LLM ---
    google_api_key: str = Field(
        default="",
        description="Google AI Studio API key. Required for embeddings and LLM calls.",
    )
    llm_model: str = Field(
        default="gemini-3.5-flash-lite",
        description="Gemini chat model used for agent reasoning.",
    )
    embedding_model: str = Field(
        default="models/gemini-embedding-001",
        description="Gemini embedding model used for document and query vectors.",
    )
    embedding_dimensions: int = Field(
        default=768,
        description="Embedding vector dimensions (must match pgvector column).",
    )

    # --- Database ---
    database_url: str = Field(
        default="postgresql+asyncpg://opsflow:opsflow_secret@localhost:5432/opsflow_db",
        description="Async SQLAlchemy DSN (asyncpg driver).",
    )
    sync_database_url: str = Field(
        default="postgresql://opsflow:opsflow_secret@localhost:5432/opsflow_db",
        description="Sync DSN for migrations and LangGraph checkpointer setup.",
    )

    # --- Redis ---
    redis_url: str = Field(default="redis://localhost:6379/0")

    # --- API ---
    api_key: str = Field(
        default="",
        description="Optional API key. When set, requests must include matching X-API-Key header.",
    )
    slack_webhook_url: str = Field(
        default="",
        description="Optional Slack incoming webhook URL for HITL approval alerts. If empty, alerts are simulated in approval state/UI.",
    )
    jwt_secret_key: str = Field(
        default="dev-only-change-me-opsflow-jwt-secret",
        description="JWT signing secret for demo/auth tokens. Override in production.",
    )
    jwt_algorithm: str = Field(default="HS256", description="JWT signing algorithm.")
    jwt_expire_minutes: int = Field(default=60, ge=1, le=24 * 60, description="JWT access token expiry in minutes.")

    # --- Celery ---
    celery_broker_url: str = Field(
        default="redis://localhost:6379/0",
        description="Celery broker URL (Redis).",
    )
    celery_result_backend: str = Field(
        default="redis://localhost:6379/0",
        description="Celery result backend URL (Redis).",
    )
    upload_dir: str = Field(
        default="/app/uploads",
        description="Shared upload directory for PDF ingestion (mounted volume in Docker).",
    )

    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"],
        description="Allowed CORS origins for the frontend.",
    )

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return a cached Settings instance (safe to call repeatedly)."""
    settings = Settings()
    # Ensure Gemini SDKs that read env vars directly use the configured key
    # instead of falling back to Application Default Credentials.
    if settings.google_api_key:
        os.environ.setdefault("GOOGLE_API_KEY", settings.google_api_key)
    return settings

