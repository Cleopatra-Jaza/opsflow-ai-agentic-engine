"""API tests for health endpoint and schema validation."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from src.main import create_app


@pytest.fixture()
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    # Prevent real DB/Redis/checkpointer connections during tests.
    import src.main as main_module

    async def noop():
        return None

    async def fake_init_checkpointer():
        class Dummy:
            async def setup(self):
                return None
        return Dummy()

    monkeypatch.setattr(main_module, "init_models", noop)
    monkeypatch.setattr(main_module, "init_redis", noop)
    monkeypatch.setattr(main_module, "close_redis", noop)
    monkeypatch.setattr(main_module, "dispose_engine", noop)
    monkeypatch.setattr(main_module, "init_checkpointer", fake_init_checkpointer)
    monkeypatch.setattr(main_module, "close_checkpointer", noop)
    monkeypatch.setattr(main_module, "set_graph", lambda g: None)
    monkeypatch.setattr(main_module, "build_graph", lambda **kwargs: object())

    app = create_app()
    with TestClient(app) as c:
        yield c


def test_health_endpoint_returns_status_shape(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    import src.main as main_module

    class FakeSession:
        async def __aenter__(self):
            return self
        async def __aexit__(self, exc_type, exc, tb):
            return False
        async def execute(self, *_args, **_kwargs):
            return None

    class FakeRedis:
        async def ping(self):
            return True

    monkeypatch.setattr(main_module, "AsyncSessionLocal", lambda: FakeSession())
    monkeypatch.setattr(main_module, "get_redis", lambda: FakeRedis())

    response = client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["postgres"] == "ok"
    assert body["redis"] == "ok"


def test_rag_search_rejects_empty_query(client: TestClient) -> None:
    response = client.post("/api/v1/rag/search", json={"query": ""})
    assert response.status_code == 422


def test_agent_stream_rejects_missing_message(client: TestClient) -> None:
    response = client.post("/api/v1/agent/stream", json={"thread_id": "t1"})
    assert response.status_code == 422


def test_agent_approve_rejects_invalid_payload(client: TestClient) -> None:
    response = client.post("/api/v1/agent/approve", json={"approved": True})
    assert response.status_code == 422
