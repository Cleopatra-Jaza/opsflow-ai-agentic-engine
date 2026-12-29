"""Application configuration loaded from environment variables.

Uses pydantic-settings so configuration is validated at startup and can be
overridden via real environment variables or a local `.env` file.
"""

from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Strongly-typed runtime configuration for the OpsFlow backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # --- Environment ---
    environment: Literal["development", "staging", "production", "test"] = "development"
    log_level: str = Field(default="INFO", description="Root log level (e.g. INFO, DEBUG).")

    # --- Google Gemini / LLM ---
    google_api_key: str = Field(
        default="",
        description="Google AI Studio API key. Required for embeddings and LLM calls.",
    )
    llm_model: str = Field(
        default="gemini-2.5-flash",
        description="Gemini chat model used for agent reasoning.",
    )
    embedding_model: str = Field(
        default="models/text-embedding-004",
        description="Gemini embedding model used for document and query vectors.",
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
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000"],
        description="Allowed CORS origins for the frontend.",
    )

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return a cached Settings instance (safe to call repeatedly)."""
    return Settings()
