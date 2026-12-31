# OpsFlow AI — Enterprise-Grade Agentic AI Operations Engine

[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Next.js](https://img.shields.io/badge/Next.js-14_App_Router-000000?logo=next.js&logoColor=white)](https://nextjs.org/)
[![LangGraph](https://img.shields.io/badge/LangGraph-HITL_State_Machine-1C3C3C)](https://langchain-ai.github.io/langgraph/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16+pgvector-Hybrid_RAG-4169E1?logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![Redis](https://img.shields.io/badge/Redis-Cache_&_Rate_Limit-DC382D?logo=redis&logoColor=white)](https://redis.io/)
[![Docker](https://img.shields.io/badge/Docker-1--Command_Deploy-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)

OpsFlow AI is an enterprise-grade agentic operations engine built for US & UK organizations that need AI automation with financial controls, compliance evidence, and human accountability. It combines policy-grounded RAG, stateful LangGraph workflows, and zero-trust approval gates to automate support and operations workflows without sacrificing governance.

## Live Demo & Walkthrough

- **Live Demo URL:** `[Live Demo URL]`
- **2-Minute Loom Walkthrough Video:** `[2-Minute Loom Walkthrough Video]`

---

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
    A["Client UI<br/>(Next.js Ops Console)<br/>RBAC + Tenant Switcher"] --> B["PII Redaction & Prompt Injection Guardrails<br/>[EMAIL/PHONE/CARD/SSN] + jailbreak/prompt-override detection"]
    B --> C["FinOps Budget Gate<br/>Per-tenant monthly spend check<br/>Block on exceed (HTTP 402)"]
    C --> D["Hybrid RAG Retrieval<br/>pgvector semantic + PostgreSQL BM25/FTS<br/>RRF fusion + Cross-Encoder rerank (FlashRank)<br/>[Page X] citations"]
    D --> E["LangGraph HITL State Machine<br/>Gemini tool-calling agent + Postgres checkpointing<br/>interrupt_before sensitive tools"]
    E --> F["Slack Webhook + Audit CSV Export<br/>Finance manager alert payload (real or simulated)<br/>Tenant-scoped compliance_audit_logs.csv"]

    C -. budget exceeded .-> X["Execution blocked<br/>Tenant monthly AI budget exceeded"]
    B -. malicious input .-> Y["Request blocked / sanitized<br/>Guardrail + redaction trace"]
    E -. approval required .-> H["HITL Approval Queue<br/>Approve / Reject (Admin only)"]
    H --> E
```

### Runtime flow (production control path)
1. **Client UI (RBAC + Tenant Switcher):** User selects tenant and role (`Support Agent` / `Finance Admin`); requests include tenant/role headers.
2. **PII Redaction & Prompt Injection Guardrails:** Incoming message is scanned for PII and prompt-injection patterns before model execution; redaction counts are logged to audit traces.
3. **FinOps Budget Gate:** Tenant month-to-date LLM spend is calculated from audit logs and compared to the configured budget cap; over-budget requests are blocked before agent execution.
4. **Hybrid RAG (pgvector + BM25 + Cross-Encoder):** Policy evidence is retrieved via dense + lexical search, fused with RRF, reranked by FlashRank, and returned with page-level citations.
5. **LangGraph HITL State Machine:** Stateful agent executes safe tools automatically but pauses before sensitive actions (refund/email) for human approval.
6. **Slack Webhook + Audit CSV Export:** HITL pause emits a Slack manager alert payload (or simulated preview when webhook is unset), and audit records can be exported as tenant-scoped CSV for compliance review.

---

## Enterprise Features

### Security, Compliance & Governance (US/UK)
- **RBAC enforcement:** Role-based controls (`Support Agent` vs `Finance Admin`) for sensitive approval actions.
- **Multi-tenant isolation controls:** Tenant context propagated via `X-Tenant-ID`; tenant-scoped data paths for CRM, RAG retrieval/ingestion, audit traces, and exports.
- **PII redaction guardrail (pre-LLM):** Regex-based detection/redaction for emails, phone numbers, credit card numbers, and SSNs with `[REDACTED]` tokens and trace logging.
- **Prompt-injection guardrails:** Blocks jailbreak/system-override/prompt-exfiltration patterns in user input and retrieved/ingested content paths.
- **Auditability & compliance export:** Execution traces (latency/tokens/cost/status/metadata) plus `GET /api/v1/audit/export` CSV download (`compliance_audit_logs.csv`).
- **Human-in-the-loop (HITL) approvals:** Sensitive actions pause for explicit admin approval/rejection with tool arguments visible in UI.

### FinOps & Reliability
- **Per-tenant budget circuit breaker:** Configurable monthly USD cap (`/api/v1/tenants/budget`, default $10.00/tenant) with pre-run enforcement (HTTP 402 on exceed).
- **Token/cost observability:** Per-step estimated USD cost and token metrics captured in audit logs and surfaced in the dashboard.
- **Resilient LLM operations:** Tenacity retries (exponential backoff) for Gemini LLM/embedding calls on transient/rate-limit failures.
- **Async ingestion pipeline:** PDF upload returns immediately (`processing`) and completes in background (`ready`/`failed`) with status polling endpoints.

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
| Data / State | PostgreSQL 16 (CRM, audit logs, ingestion status, budgets, checkpoints), Redis (cache/rate-limit support) |
| Security / Compliance | RBAC, tenant isolation, PII redaction, prompt-injection guardrails, audit CSV export |
| FinOps / Reliability | Per-tenant budget caps, HTTP 402 circuit breaker, tenacity retries, async background ingestion |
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
- `postgres` (pgvector-enabled PostgreSQL)
- `redis` (cache)

---

## Demo Workflow (Recommended)

1. Open the dashboard and select a **Tenant** and **Role**.
2. Click **Load Demo Policy PDF** (or upload a PDF) and watch ingestion status (`processing` -> `ready`).
3. Run a policy question to validate grounded RAG + `[Page X]` citations.
4. Run a high-risk refund scenario to trigger the **HITL approval gate**.
5. As `Finance Admin`, approve/reject in the queue and inspect the **Slack Manager Alert Payload** preview.
6. Review latency/token/cost traces and export **Compliance CSV**.
7. Lower tenant budget cap to test the **FinOps circuit breaker** (HTTP 402).

---

## Key API Endpoints

- `GET /api/v1/health` - service health (Postgres/Redis)
- `POST /api/v1/agent/stream` - SSE agent execution (trace/approval/answer/metrics)
- `GET /api/v1/agent/approvals` / `POST /api/v1/agent/approve` - HITL queue and approval actions (admin-gated)
- `POST /api/v1/rag/upload` - async PDF ingestion (background processing)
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
│   ├── src/core/            # Config, DB models, budget, retry, logging, security
│   ├── src/rag/             # Ingestion, chunking, hybrid retrieval, reranker
│   ├── alembic/             # DB migrations
│   └── scripts/             # Migration runner, seed/init utilities
├── frontend/                # Next.js operations console (RBAC/tenant/HITL/observability)
├── .github/workflows/       # CI (ruff, migration check, pytest, docker builds)
├── docker-compose.yml       # Full local stack
└── .env.example             # Environment template
```
