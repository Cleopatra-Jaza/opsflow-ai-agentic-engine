# OpsFlow AI — Enterprise-Grade Agentic AI Operations Engine

[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Next.js](https://img.shields.io/badge/Next.js-14_App_Router-000000?logo=next.js&logoColor=white)](https://nextjs.org/)
[![LangGraph](https://img.shields.io/badge/LangGraph-HITL_State_Machine-1C3C3C)](https://langchain-ai.github.io/langgraph/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16+pgvector-Hybrid_RAG-4169E1?logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![Redis](https://img.shields.io/badge/Redis-Cache_&_Rate_Limit-DC382D?logo=redis&logoColor=white)](https://redis.io/)
[![Docker](https://img.shields.io/badge/Docker-1--Command_Deploy-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)

[![Live Interactive Demo](https://img.shields.io/badge/Live_Interactive_Demo-Cloud_Demo_Mode-059669?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.app)

> **Live Interactive Demo — Cloud Demo Mode**
> Open the hosted Vercel frontend: **https://vercel.app**. It runs as a standalone interactive preview with simulated RAG, JWT RBAC, and HITL approvals — no backend required — so you can explore the console, login flows, approvals, and exports immediately. For full backend execution (real retrieval/LLM calls, audit records, and PDF exports), use the **1-Command Docker Quickstart** below.

OpsFlow AI is an enterprise-grade agentic operations engine built for US & UK organizations that need AI automation with financial controls, compliance evidence, and human accountability. It combines policy-grounded RAG, stateful LangGraph workflows, and zero-trust approval gates to automate support and operations workflows without sacrificing governance.

## Executive Summary (Business ROI)

OpsFlow is designed to move AI from demo to controlled production deployment by targeting the highest-cost operational bottlenecks and the highest-risk compliance gaps.

| Business outcome | How OpsFlow delivers |
|---|---|
| **Automated Tier-1/Tier-2 support resolution** | Resolves policy and account questions by combining live CRM/order lookup with grounded policy retrieval (citations to source pages), reducing manual triage and handle time for repetitive support workflows. |
| **Zero-trust HITL financial safety** | High-risk actions (refunds/emails) are never auto-executed blindly. LangGraph pauses at a sensitive-tool gate (`interrupt_before`) so Finance/Admin reviewers approve or reject with full tool-call context before execution. |
| **GDPR/SOC2-aligned compliance controls** | PII redaction before LLM processing, prompt-injection guardrails, tenant-scoped data access, immutable-style audit traces, and exportable compliance CSV logs support governance, audit readiness, and least-privilege operations. |
| **FinOps cost governance** | Per-tenant monthly AI spend limits and a pre-execution budget circuit breaker (HTTP 402) prevent uncontrolled LLM spend and enable predictable operating costs. |
| **Faster time-to-production** | Dockerized stack, Alembic migrations, CI checks, and observability (latency/tokens/cost traces) reduce deployment risk and operational blind spots. |

---

## System Architecture

```mermaid
flowchart LR
    A["Client UI<br/>(Next.js Ops Console)<br/>JWT Auth (demo-login) + RBAC + Tenant Switcher"] --> AUTH["JWT Bearer Gate<br/>Verified claims: tenant_id + role<br/>support_agent / finance_admin"]
    AUTH --> B["PII Redaction & Prompt Injection Guardrails<br/>[EMAIL/PHONE/CARD/SSN] + jailbreak/prompt-override detection"]
    B --> C["FinOps Budget Gate<br/>Per-tenant monthly spend check<br/>Block on exceed (HTTP 402)"]
    C --> D["Hybrid RAG Retrieval<br/>pgvector semantic + PostgreSQL BM25/FTS<br/>RRF fusion + Cross-Encoder rerank (FlashRank)<br/>[Page X] citations"]
    D --> E["LangGraph HITL State Machine<br/>Gemini tool-calling agent + Postgres checkpointing<br/>interrupt_before sensitive tools"]
    E --> F["Slack Webhook + Audit CSV Export<br/>Finance manager alert payload (real or simulated)<br/>Tenant-scoped compliance_audit_logs.csv"]

    C -. budget exceeded .-> X["Execution blocked<br/>Tenant monthly AI budget exceeded"]
    B -. malicious input .-> Y["Request blocked / sanitized<br/>Guardrail + redaction trace"]
    E -. approval required .-> H["HITL Approval Queue<br/>Approve / Reject (Finance Admin only)"]
    H --> E
```

## Product Walkthrough & Visual Showcase

A guided tour of the four primary surfaces plus the two client reports generated from the audit log. Every image is stored in `docs/screenshots/` under the exact filename shown; all data is tenant-scoped and rendered from the current JWT session.

### Core UI screens

| Screen | Screenshot | Filename | What you see |
| --- | --- | --- | --- |
| **3D Interactive Governance Landing** | ![3D Interactive Governance Landing](docs/screenshots/intro-3d.png) | `intro-3d.png` | Obsidian landing page with a live WebGL governance core, the four-step pipeline, and a single path into the demo console. |
| **Zero-Trust Enterprise Login & JWT RBAC** | ![Zero-Trust Enterprise Login & JWT RBAC](docs/screenshots/enterprise-login.png) | `enterprise-login.png` | Dark enterprise login with tenant selection, JWT issuance, and role-aware access (`support_agent` vs `finance_admin`). |
| **Autonomous Operations Console & HITL Gate** | ![Autonomous Operations Console & HITL Gate](docs/screenshots/operations-console.png) | `operations-console.png` | RAG chat with citations and streaming traces, plus the human-in-the-loop approval queue for sensitive actions such as refunds and outbound email. |
| **Executive FinOps & Telemetry Dashboard** | ![Executive FinOps & Telemetry Dashboard](docs/screenshots/analytics-dashboard.png) | `analytics-dashboard.png` | FinOps KPIs, latency/token/cost telemetry, the governance audit table, and PDF export controls. |

### Downloadable client reports

| Downloadable report | Screenshot | Filename | What it contains |
| --- | --- | --- | --- |
| **Audit Execution Trace PDF** | ![Audit Execution Trace PDF](docs/screenshots/audit-report-pdf.png) | `audit-report-pdf.png` | Per-tenant execution trace and step audit log with latency, tokens, cost, PII-redaction, and approval events for compliance review. |
| **Executive Compliance Report PDF** | ![Executive Compliance Report PDF](docs/screenshots/compliance-report-pdf.png) | `compliance-report-pdf.png` | Executive governance summary: PII shield status, HITL pause counts, spend/token totals, and audit events. |

Both PDFs are served by `GET /api/v1/audit/export/pdf` with the user's JWT and filtered to the token's tenant. The console's **Audit PDF** button saves `opsflow-audit-report.pdf`; the **Compliance PDF** button saves `opsflow-compliance-report.pdf`. The `/export/compliance-pdf` fpdf2 endpoint remains available for the executive-summary layout.

### Runtime flow (production control path)
1. **JWT Auth + RBAC (demo-login):** The UI calls `POST /api/v1/auth/demo-login` with the selected tenant and role (`support_agent` / `finance_admin`), stores the signed JWT, and sends `Authorization: Bearer <token>` on every backend request. Tenant and role are resolved exclusively from verified JWT claims.
2. **PII Redaction & Prompt Injection Guardrails:** Incoming message is scanned for PII and prompt-injection patterns before model execution; redaction counts are logged to audit traces.
3. **FinOps Budget Gate:** Tenant month-to-date LLM spend is calculated from audit logs and compared to the configured budget cap; over-budget requests are blocked before agent execution.
4. **Hybrid RAG (pgvector + BM25 + Cross-Encoder):** Policy evidence is retrieved via dense + lexical search, fused with RRF, reranked by FlashRank, and returned with page-level citations.
5. **LangGraph HITL State Machine:** Stateful agent executes safe tools automatically but pauses before sensitive actions (refund/email) for human approval.
6. **Slack Webhook + Audit CSV Export:** HITL pause emits a Slack manager alert payload (or simulated preview when webhook is unset), and audit records can be exported as tenant-scoped CSV for compliance review.

> **PDF ingestion path:** PDF uploads are persisted to the shared `/app/uploads` volume and processed by a persistent Celery worker (Redis broker/result backend) rather than in-memory FastAPI background tasks. The worker runs the async chunk/embed/index pipeline and transitions the ingestion record from `processing` to `ready` or `failed`.

---

## Enterprise Features

### Security, Compliance & Governance (US/UK)
- **JWT Bearer authentication + RBAC:** Signed JWT access tokens (PyJWT) issued by `POST /api/v1/auth/demo-login` for a chosen tenant/role; roles normalize to `support_agent` and `finance_admin`. All protected APIs read tenant and role only from verified token claims, and `POST /api/v1/agent/approve` requires `finance_admin` (HTTP 403 otherwise). The frontend stores the JWT and sends `Authorization: Bearer <token>` on every request.
- **Multi-tenant isolation controls:** Tenant context is derived exclusively from JWT `tenant_id` claims (legacy `X-Tenant-ID` headers are no longer trusted); tenant-scoped data paths for CRM, RAG retrieval/ingestion, audit traces, and exports.
- **PII redaction guardrail (pre-LLM):** Regex-based detection/redaction for emails, phone numbers, credit card numbers, and SSNs with `[REDACTED]` tokens and trace logging.
- **Prompt-injection guardrails:** Blocks jailbreak/system-override/prompt-exfiltration patterns in user input and retrieved/ingested content paths.
- **Auditability & compliance export:** Execution traces (latency/tokens/cost/status/metadata) plus `GET /api/v1/audit/export` CSV download (`compliance_audit_logs.csv`).
- **Human-in-the-loop (HITL) approvals:** Sensitive actions pause for explicit admin approval/rejection with tool arguments visible in UI.

### FinOps & Reliability
- **Per-tenant budget circuit breaker:** Configurable monthly USD cap (`/api/v1/tenants/budget`, default $10.00/tenant) with pre-run enforcement (HTTP 402 on exceed).
- **Token/cost observability:** Per-step estimated USD cost and token metrics captured in audit logs and surfaced in the dashboard.
- **Resilient LLM operations:** Tenacity retries (exponential backoff) for Gemini LLM/embedding calls on transient/rate-limit failures.
- **Persistent Celery + Redis ingestion worker:** `POST /api/v1/rag/upload` stores the PDF in the shared `/app/uploads` volume (Docker named volume `rag_uploads`), creates a `processing` ingestion record, and enqueues `ingest_pdf_document_task` on Celery (Redis broker/result backend, JSON serialization, `task_acks_late=True`, retries). The worker updates PostgreSQL to `ready`/`failed`; status is exposed via `/api/v1/rag/documents`.

### Agentic RAG & Operations Automation
- **Hybrid RAG retrieval:** pgvector semantic search + PostgreSQL BM25/FTS lexical search + RRF fusion.
- **Cross-encoder reranking:** FlashRank reranker for higher-precision evidence selection (safe fallback when unavailable).
- **Citation-grounded answers:** Retrieved evidence includes `[Page X]` citations and section metadata for verification.
- **Stateful agent orchestration:** LangGraph + Postgres checkpointer for durable workflow state and resumable HITL execution.
- **Slack HITL notifications:** Real webhook delivery when configured; simulated payload preview in UI when not configured.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Lucide |
| Backend API | FastAPI, Pydantic v2, SSE streaming |
| Agent Orchestration | LangGraph (stateful graph, `interrupt_before` HITL), LangChain tool calling |
| LLM / Embeddings | Google Gemini `gemini-3.5-flash-lite` + `models/gemini-embedding-001` (768-dim) |
| Retrieval (RAG) | PostgreSQL + pgvector (cosine), PostgreSQL FTS (`tsvector`/BM25-style), RRF fusion, FlashRank cross-encoder |
| Data / State | PostgreSQL 16 (CRM, audit logs, ingestion status, budgets, checkpoints), Redis (cache/rate-limit + Celery broker/result backend) |
| Security / Compliance | JWT Bearer auth (PyJWT) + RBAC (`support_agent` / `finance_admin`), tenant claims isolation, PII redaction, prompt-injection guardrails, audit CSV export |
| FinOps / Reliability | Per-tenant budget caps, HTTP 402 circuit breaker, tenacity retries, Celery + Redis persistent PDF ingestion worker |
| DevOps | Docker / Docker Compose, Alembic migrations, GitHub Actions CI, Pytest, Ruff |

---

## 1-Command Quickstart (Docker)

### Prerequisites
- Docker + Docker Compose
- Google AI Studio API key (`GOOGLE_API_KEY`)

### Run
1. Configure environment:
   ```bash
   cp .env.example .env
   # Set GOOGLE_API_KEY in .env
   ```
2. Start the full stack (build + run):
   ```bash
   docker compose up --build
   ```
3. Open:
   - Frontend (Ops Console): `http://localhost:3000`
   - Backend API (Swagger): `http://localhost:8000/docs`
   - Health check: `http://localhost:8000/api/v1/health`

### What gets started
- `frontend` (Next.js UI)
- `backend` (FastAPI + LangGraph + RAG APIs)
- `celery-worker` (persistent PDF ingestion: `celery -A src.worker.celery_app worker --loglevel=info --concurrency=2`)
- `postgres` (pgvector-enabled PostgreSQL)
- `redis` (cache + Celery broker/result backend)
- shared `rag_uploads` volume mounted at `/app/uploads` on both `backend` and `celery-worker`

---

## Demo Workflow (Recommended)

1. Open the dashboard and select a **Tenant** and **Role** — the UI requests a JWT via `POST /api/v1/auth/demo-login` and attaches it as `Authorization: Bearer <token>` to all requests.
2. Click **Load Demo Policy PDF** (or upload a PDF) and watch ingestion status (`processing` -> `ready`) as the Celery worker processes it from the shared `/app/uploads` volume.
3. Run a policy question to validate grounded RAG + `[Page X]` citations.
4. Run a high-risk refund scenario to trigger the **HITL approval gate**.
5. As `Finance Admin`, approve/reject in the queue and inspect the **Slack Manager Alert Payload** preview.
6. Review latency/token/cost traces and export **Compliance CSV**.
7. Lower tenant budget cap to test the **FinOps circuit breaker** (HTTP 402).

---

## Key API Endpoints

- `GET /api/v1/health` - service health (Postgres/Redis)
- `POST /api/v1/auth/demo-login` - issue a JWT for a tenant + role (`support_agent` / `finance_admin`) for demo/testing
- `POST /api/v1/auth/login` - exchange an email + password (and optional `tenant_id`) for a JWT via the demo credential store; returns the same `access_token` / `user` payload as `demo-login`
- `GET /api/v1/audit/export/pdf` - tenant-scoped PDF compliance audit report generated from the audit log (Bearer JWT required; the console downloads it as `opsflow-audit-report.pdf` for Audit PDF and `opsflow-compliance-report.pdf` for Compliance PDF)
- `POST /api/v1/agent/stream` - SSE agent execution (trace/approval/answer/metrics)
- `GET /api/v1/agent/approvals` / `POST /api/v1/agent/approve` - HITL queue and approval actions (`finance_admin` required)
- `POST /api/v1/rag/upload` - PDF upload persisted to shared volume + Celery ingestion (`processing`)
- `GET /api/v1/rag/documents` - ingestion statuses (`processing`/`ready`/`failed`)
- `POST /api/v1/rag/search` - hybrid RAG search + reranking
- `GET /api/v1/tenants/budget` / `POST /api/v1/tenants/budget` - per-tenant budget status/update
- `GET /api/v1/audit/export` - tenant-scoped compliance audit CSV export

---

## Local Development (Optional)

### Backend
```bash
cd backend
python -m venv .venv
# Windows: .\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
python -m src.main
```

### Celery worker (PDF ingestion, optional locally)
Requires Redis running (`REDIS_URL` / `CELERY_BROKER_URL` / `CELERY_RESULT_BACKEND`).
```bash
cd backend
celery -A src.worker.celery_app worker --loglevel=info --concurrency=2
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

### Migrations (Alembic)
```bash
cd backend
python scripts/run_migrations.py
# or: alembic upgrade head
```

---

## Security & Compliance Notes

- Use `.env` for local secrets and a managed secrets store in production (never commit real keys).
- JWT access tokens are signed with `JWT_SECRET_KEY` (`HS256` by default, configurable via `JWT_ALGORITHM`, expiry `JWT_EXPIRE_MINUTES`, default 60 min). Rotate the secret per environment and replace `demo-login` with a real identity provider flow in production.
- Enable `SLACK_WEBHOOK_URL` for real Slack delivery; when unset, HITL Slack alerts are simulated and visible in the UI for demos.
- Budget enforcement is tenant-scoped and based on recorded model usage cost; tune limits/policies per environment.
- `init_models()` supports local bootstrap; production deployments should use Alembic migrations as the source of schema truth.
- This repository provides technical controls that support GDPR/SOC2 programs, but organizational compliance also requires policies, access reviews, monitoring, and legal/process controls outside code.

---

## Project Structure

```text
opsflow-ai-agentic-engine/
├── backend/                 # FastAPI + LangGraph + RAG + security/FinOps APIs
│   ├── src/agent/           # Graph, tools, guardrails, PII redaction, Slack alerts
│   ├── src/api/             # Agent/RAG/CRM/Audit/Tenant endpoints
│   ├── src/core/            # Config, DB models, budget, retry, logging, JWT auth
│   ├── src/rag/             # Ingestion, chunking, hybrid retrieval, reranker
│   ├── src/worker/          # Celery app + persistent PDF ingestion task
│   ├── alembic/             # DB migrations
│   └── scripts/             # Migration runner, seed/init utilities
├── frontend/                # Next.js operations console (RBAC/tenant/HITL/observability)
├── .github/workflows/       # CI (ruff, migration check, pytest, docker builds)
├── docker-compose.yml       # Full local stack
└── .env.example             # Environment template
```
