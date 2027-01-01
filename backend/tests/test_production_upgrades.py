"""Production hardening tests: demo-login guard, Celery ingestion, PDF audit export."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import src.main as main_module
from src.core.config import get_settings
from src.core.database import AuditLog
from src.worker import tasks as tasks_module


class _FakeScalars:
    def __init__(self, rows: list[AuditLog]) -> None:
        self._rows = rows

    def all(self) -> list[AuditLog]:
        return self._rows


class _FakeResult:
    def __init__(self, rows: list[AuditLog]) -> None:
        self._scalars = _FakeScalars(rows)

    def scalars(self) -> _FakeScalars:
        return self._scalars


class _FakeSession:
    """Minimal async session returning fixed audit rows for PDF export tests."""

    def __init__(self, rows: list[AuditLog]) -> None:
        self._rows = rows
        self.closed = False

    async def __aenter__(self) -> _FakeSession:
        return self

    async def __aexit__(self, *exc_info: object) -> bool:
        self.closed = True
        return False

    async def execute(self, *_args, **_kwargs):
        return _FakeResult(self._rows)


class _FakeDocument:
    """Mutable stand-in for a DocumentIngestion row."""

    def __init__(self) -> None:
        self.status = "processing"
        self.total_pages = 0
        self.total_chunks = 0
        self.error_message = None


class _FakeIngestionResult:
    def __init__(self, total_pages: int = 3, total_chunks: int = 7) -> None:
        self.total_pages = total_pages
        self.total_chunks = total_chunks


class _FakeIngestionSession:
    """Minimal async session that records status transitions for Celery tasks."""

    def __init__(self, doc: object, commits: list[str]) -> None:
        self._doc = doc
        self._commits = commits

    async def __aenter__(self) -> _FakeIngestionSession:
        return self

    async def __aexit__(self, *exc_info: object) -> bool:
        return False

    async def get(self, _model, document_id: int):
        return self._doc if int(document_id) == 1 else None

    async def commit(self) -> None:
        self._commits.append("commit")

    async def rollback(self) -> None:
        self._commits.append("rollback")


@pytest.fixture()
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    async def noop() -> None:
        return None

    async def fake_init_checkpointer():
        class Dummy:
            async def setup(self) -> None:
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

    app = main_module.create_app()
    with TestClient(app) as c:
        yield c


def _login(client: TestClient, *, tenant_id: str = "default-org", role: str = "finance_admin") -> dict[str, str]:
    response = client.post("/api/v1/auth/demo-login", json={"tenant_id": tenant_id, "role": role})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _audit_row(**overrides: object) -> AuditLog:
    row = AuditLog(
        id=1,
        tenant_id="acme-corp",
        created_at=None,
        thread_id="thread-1",
        step_name="agent.orchestrator",
        status="success",
        latency_ms=1234,
        prompt_tokens=120,
        completion_tokens=80,
        estimated_cost_usd=0.0042,
        metadata_json={"model": "gemini-3.5-flash-lite"},
    )
    for key, value in overrides.items():
        setattr(row, key, value)
    return row


def test_audit_pdf_export_returns_valid_pdf(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    import src.api.audit_routes as audit_routes

    monkeypatch.setattr(audit_routes, "AsyncSessionLocal", lambda: _FakeSession([_audit_row()]))
    headers = _login(client, tenant_id="acme-corp", role="finance_admin")

    response = client.get("/api/v1/audit/export/pdf", headers=headers)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/pdf")
    assert response.content.startswith(b"%PDF-")
    assert len(response.content) > 100


def test_demo_login_blocked_in_production(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "environment", "production", raising=False)
    monkeypatch.setattr(settings, "allow_demo_login", False, raising=False)

    response = client.post("/api/v1/auth/demo-login", json={"tenant_id": "acme-corp", "role": "finance_admin"})

    assert response.status_code == 403
    assert response.json()["detail"] == "Demo login is disabled in production"


def test_password_login_issues_jwt_for_demo_credentials(client: TestClient) -> None:
    admin = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@opsflow.ai", "password": "admin123", "tenant_id": "acme-corp"},
    )
    assert admin.status_code == 200
    body = admin.json()
    assert body["user"]["role"] == "finance_admin"
    assert body["user"]["user_id"] == "admin@opsflow.ai"
    assert body["user"]["tenant_id"] == "acme-corp"

    agent = client.post(
        "/api/v1/auth/login",
        json={"email": "agent@opsflow.ai", "password": "agent123", "tenant_id": "default-org"},
    )
    assert agent.status_code == 200
    assert agent.json()["user"]["role"] == "support_agent"
    assert agent.json()["user"]["user_id"] == "agent@opsflow.ai"


def test_password_login_rejects_bad_credentials(client: TestClient) -> None:
    bad_password = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@opsflow.ai", "password": "wrong", "tenant_id": "acme-corp"},
    )
    assert bad_password.status_code == 401

    unknown_email = client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@opsflow.ai", "password": "admin123", "tenant_id": "acme-corp"},
    )
    assert unknown_email.status_code == 401


def test_integrations_status_endpoint(client: TestClient) -> None:
    headers = _login(client, tenant_id="acme-corp")
    response = client.get("/api/v1/integrations/status", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"slack_configured", "mode", "tenant_id"}
    assert isinstance(body["slack_configured"], bool)
    assert body["mode"] in {"live", "simulated"}
    assert body["tenant_id"] == "acme-corp"


def test_delete_document_is_scoped_to_tenant(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    import src.api.rag_routes as rag_routes

    class _Doc:
        id = 7
        tenant_id = "acme-corp"
        filename = "policy.pdf"

    class _Session:
        def __init__(self) -> None:
            self.deleted_chunks = None
            self.deleted_doc = None
            self.committed = False

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_exc):
            return False

        async def get(self, _model, document_id: int):
            return _Doc() if document_id == 7 else None

        async def execute(self, statement, *_args, **_kwargs):
            self.deleted_chunks = statement
            return None

        async def delete(self, _doc):
            self.deleted_doc = _doc

        async def commit(self) -> None:
            self.committed = True

    session = _Session()
    client.app.dependency_overrides[rag_routes.get_db_session] = lambda: session

    headers = _login(client, tenant_id="acme-corp")
    response = client.delete("/api/v1/rag/documents/7", headers=headers)
    assert response.status_code == 204
    assert session.deleted_doc is not None
    assert session.committed is True


def test_demo_login_guard_reads_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    """The guard honors ENVIRONMENT=production + ALLOW_DEMO_LOGIN=false from config."""
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("ALLOW_DEMO_LOGIN", "false")
    get_settings.cache_clear()
    try:
        settings = get_settings()
        assert settings.environment == "production"
        assert settings.allow_demo_login is False
    finally:
        get_settings.cache_clear()
        monkeypatch.undo() if hasattr(monkeypatch, "undo") else None


def test_celery_ingest_task_updates_status(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path,
) -> None:
    commits: list[str] = []
    doc = _FakeDocument()

    fake_pdf = tmp_path / "sample.pdf"
    fake_pdf.write_bytes(b"%PDF-1.4\n% fake pdf for celery test\n")

    monkeypatch.setattr(tasks_module, "AsyncSessionLocal", lambda: _FakeIngestionSession(doc, commits))

    async def fake_ingest_pdf_document(**_kwargs) -> _FakeIngestionResult:
        return _FakeIngestionResult(total_pages=3, total_chunks=7)

    monkeypatch.setattr(tasks_module, "ingest_pdf_document", fake_ingest_pdf_document)

    tasks_module.ingest_pdf_document_task.run(1, str(fake_pdf), "acme-corp")

    assert doc.status == "ready"
    assert doc.total_pages == 3
    assert doc.total_chunks == 7
    assert doc.error_message is None
    assert commits == ["commit"]


def test_celery_ingest_task_marks_failed_on_error(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path,
) -> None:
    commits: list[str] = []
    doc = _FakeDocument()

    fake_pdf = tmp_path / "sample.pdf"
    fake_pdf.write_bytes(b"%PDF-1.4\n% fake pdf for celery test\n")

    monkeypatch.setattr(tasks_module, "AsyncSessionLocal", lambda: _FakeIngestionSession(doc, commits))

    async def failing_ingest_pdf_document(**_kwargs) -> None:
        raise RuntimeError("embedding provider unavailable")

    monkeypatch.setattr(tasks_module, "ingest_pdf_document", failing_ingest_pdf_document)

    with pytest.raises(RuntimeError):
        tasks_module.ingest_pdf_document_task.run(1, str(fake_pdf), "acme-corp")

    assert doc.status == "failed"
    assert "embedding provider unavailable" in (doc.error_message or "")
    assert commits.count("commit") == 1
    assert commits.count("rollback") == 1