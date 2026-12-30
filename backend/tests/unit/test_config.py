"""Unit tests for configuration defaults."""

from src.core.config import Settings


def test_settings_defaults() -> None:
    settings = Settings(
        _env_file=None,
        google_api_key="test-key",
    )
    assert settings.environment in {"development", "staging", "production", "test"}
    assert settings.llm_model == "gemini-3.5-flash-lite"
    assert settings.embedding_model == "models/gemini-embedding-001"


def test_cors_defaults_include_local_frontend() -> None:
    settings = Settings(_env_file=None, google_api_key="test-key")
    assert "http://localhost:3000" in settings.cors_origins
