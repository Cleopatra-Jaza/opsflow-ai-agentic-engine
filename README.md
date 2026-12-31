# OpsFlow AI — Enterprise Agentic RAG & Operations Engine

[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Next.js](https://img.shields.io/badge/Next.js-14_App_Router-000000?logo=next.js&logoColor=white)](https://nextjs.org/)
[![LangGraph](https://img.shields.io/badge/LangGraph-Stateful_Agent_Orchestration-1C3C3C)](https://langchain-ai.github.io/langgraph/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16+pgvector-Hybrid_RAG-4169E1?logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![Redis](https://img.shields.io/badge/Redis-Cache_%26_Rate_Limit-DC382D?logo=redis&logoColor=white)](https://redis.io/)
[![Gemini](https://img.shields.io/badge/Google_Gemini-3.5_Flash_Lite_%2B_Embeddings-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![Docker](https://img.shields.io/badge/Docker-Compose_Ready-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)

**OpsFlow AI** is a production-grade reference implementation of an enterprise agentic operations platform: a policy-grounded RAG assistant that can look up live CRM data, reason over company documents with verifiable citations, and execute high-stakes workflow actions **only after human approval**.

It is built for the real enterprise constraints that block AI rollouts: hallucinated answers, unauthorized tool actions, and no visibility into latency/cost.

---

## 1) Executive Overview & Business Value

Most “AI agent” demos fail in production for three reasons. OpsFlow is designed to solve them directly:

| Enterprise Risk | What Usually Goes Wrong | How OpsFlow Solves It |
|---|---|---|
| **Hallucinated policy answers** | LLM answers sound confident but are not grounded in source documents. | **Hybrid RAG** (pgvector semantic + PostgreSQL BM25/`tsvector` lexical) fused with **RRF** and reranked by **FlashRank**, returning answers with exact **`[Page X]` citations** and source excerpts. |
| **Unauthorized AI actions** | Agents can issue refunds/emails or mutate systems without control. | **Stateful LangGraph orchestration** with PostgreSQL checkpointing and an **`interrupt_before=["sensitive_tools"]` Human-in-the-Loop gate**. Refund/email actions pause until an operator approves or rejects. |
| **No cost/latency governance** | Teams can’t audit what the agent did, how long it took, or what it cost. | **Real-time SSE execution traces** + per-step audit logs capturing latency, prompt/completion tokens, and estimated USD cost; Redis semantic cache for read-only responses. |

### Business outcomes this architecture enables
- **Faster support/ops resolution**: agents can combine policy knowledge + live CRM/order context in one workflow.
- **Safer automation**: high-risk actions are policy-checked and approval-gated, not blindly executed.
- **Audit-ready AI operations**: every run produces traceable evidence (citations, tool calls, approvals, costs).
- **Lower deployment risk**: modular FastAPI + Docker + CI + eval harness makes the system portable into real enterprise stacks.

---

## Live Dashboard Preview

![OpsFlow dashboard overview](docs/screenshots/dashboard-overview.png)

![OpsFlow HITL approval gate](docs/screenshots/hitl-approval-gate.png)

---

## 2) System Architecture (Mermaid)

```mermaid
graph TD
    U[Ops User / Support Agent] --> UI[Next.js 14 3-Column Operations Console<br/>Knowledge + CRM + Scenarios | Streaming Chat | HITL Queue + Cost Inspector]

    UI -->|POST /api/v1/agent/stream SSE| API[FastAPI SSE Gateway]
    UI -->|RAG Upload / Demo Policy / Search| API
    UI -->|CRM Overview / Reset| API
    UI -->|Approvals / Traces| API

    API --> CACHE[Redis Semantic Cache<br/>Read-only response cache + rate limiting]
    CACHE -->|Cache hit| API

    API --> GRAPH[LangGraph Agent Orchestrator<br/>Gemini 3.5 Flash Lite tool-calling agent]
    GRAPH --> CP[(PostgreSQL Checkpointer<br/>LangGraph state persistence)]
    GRAPH -->|Safe tools| SAFE[Safe Read-Only Tools<br/>CRM lookup + Policy search]
    GRAPH -->|Sensitive tool call| HITL{interrupt_before<br/>sensitive_tools<br/>HITL Safety Gate}
    HITL -->|Paused| AQ[Approval Queue<br/>Approve / Reject]
    AQ -->|Approve| SENS[Sensitive Tools<br/>issue_customer_refund<br/>send_customer_email]
    AQ -->|Reject + ToolMessage| GRAPH
    SENS --> CRM[(PostgreSQL CRM Tables<br/>customers / orders / audit_logs)]
    SAFE --> CRM

    SAFE --> RAG[Hybrid RAG Pipeline]
    RAG --> EMB[Gemini Embeddings<br/>models/gemini-embedding-001<br/>768-dim Matryoshka truncation]
    EMB --> VEC[(pgvector<br/>Cosine similarity search)]
    RAG --> LEX[(PostgreSQL FTS / tsvector<br/>BM25-style lexical ranking)]
    VEC --> RRF[RRF Fusion<br/>1/(60 + rank_vec) + 1/(60 + rank_bm25)]
    LEX --> RRF
    RRF --> RR[FlashRank Reranker<br/>ms-marco-TinyBERT-L-2-v2]
    RR --> CITES[Top Evidence Chunks<br/>Exact Page X citations + section headers]
    CITES --> GRAPH

    GRAPH -->|trace / approval_required / answer / metrics / done| API
    API -->|SSE events| UI
    API --> OBS[Audit & Observability<br/>Latency + tokens + estimated USD cost]
    OBS --> CRM
```

---

## 3) Key Engineering Highlights

### Hybrid Retrieval + `[Page X]` Citations (Grounded RAG)
- **Ingestion pipeline**: PDF extraction with `pypdf`, page-aware chunking, section-header detection, and overlap-aware splitting for citation fidelity.
- **Embeddings**: Google Gemini `models/gemini-embedding-001` (output truncated to 768 dims for pgvector compatibility) stored in `pgvector`.
- **Hybrid search**: dense vector similarity (`pgvector` cosine distance) + lexical PostgreSQL full-text search (`tsvector` / `ts_rank_cd`) fused via **Reciprocal Rank Fusion (RRF)**.
- **Precision reranking**: FlashRank cross-encoder reranks fused candidates before answer generation (with safe fallback to hybrid/RRF ordering when unavailable).
- **Verifiable outputs**: retrieved evidence carries filename, section header, scores, and exact **`[Page X]`** citations surfaced in the UI citation inspector.

### Stateful HITL Approval Gates (Safe Agent Actions)
- **LangGraph stateful workflow** with PostgreSQL checkpointing (`AsyncPostgresSaver` + psycopg pool).
- **Tool risk split**:
  - Safe/read-only: `lookup_customer_and_orders`, `search_company_policy`
  - Sensitive/mutating: `issue_customer_refund`, `send_customer_email`
- **Hard safety gate**: graph compiled with `interrupt_before=["sensitive_tools"]` so high-stakes actions pause automatically.
- **Operator control**: dashboard approval queue shows exact tool name + JSON args; approve resumes execution, reject injects a rejection `ToolMessage` and the agent responds gracefully.
- **Policy-aware behavior**: system prompt requires CRM + policy verification before refund/email actions.

### Real-Time SSE Observability & Token/Cost Tracking
- **Streaming UX**: FastAPI SSE emits `trace`, `approval_required`, `answer`, `metrics`, and `done` events for transparent agent execution.
- **Live ops console**: Next.js dashboard renders reasoning steps, paused approvals, and final answers in real time.
- **Audit logging**: per-step records persisted to `audit_logs` (latency, token counts, estimated USD cost, status, metadata).
- **Cost governance**: Gemini pricing-aware cost estimation utility for token/cost visibility (useful for budgeting and optimization).

### Automated LLM-as-a-Judge Evaluation (RAG Quality)
- **Golden dataset** (`backend/src/evals/dataset.py`) covering refund/SLA/fraud/comms policy scenarios with required citations and ground-truth context.
- **Deterministic judge** (`temperature=0`) scores **Faithfulness**, **Answer Relevance**, and **Context Recall** (0.0–1.0) using structured Pydantic output.
- **Benchmark runner** (`python -m src.evals.run_evals`) executes retrieval + rerank, computes avg scores + p50/p95 latency, prints a Markdown table, and saves JSON results.

---

## 4) Automated RAG Evaluation Benchmark

> **Source:** `backend/data/eval_results.json` (generated via `python -m src.evals.run_evals` on 2026-12-30 with the bundled demo policy ingested).  
> **Reproduce:** load the demo policy, configure `GOOGLE_API_KEY`, then run `python -m src.evals.run_evals`.

| Case ID | Question (Summary) | Faithfulness (0-1) | Answer Relevance (0-1) | Context Recall (0-1) | Citations OK | Retrieval Latency (ms) |
|---|---|---:|---:|---:|:---:|---:|
| `refund-001` | Enterprise refund window + unused seats | 1.00 | 1.00 | 1.00 | ✅ | 2106.4 |
| `refund-002` | Starter vs Enterprise refund differences | 1.00 | 1.00 | 1.00 | ✅ | 2694.1 |
| `fraud-001` | HITL approval threshold for refunds > $500 | 1.00 | 1.00 | 1.00 | ✅ | 2160.5 |
| `fraud-002` | Fraud escalation SLA timings | 1.00 | 1.00 | 1.00 | ✅ | 2494.9 |
| `sla-001` | Uptime credit tier for 95.0%-99.0% | 1.00 | 1.00 | 1.00 | ✅ | 1809.2 |
| `comms-001` | Communication + recordkeeping requirements | 1.00 | 1.00 | 1.00 | ✅ | 3531.1 |
| **Aggregate** | **6-case golden set** | **1.00 avg** | **1.00 avg** | **1.00 avg** | **6/6** | **p50 2327.72 / p95 3321.85** |

**Evaluation command (generates/refreshes artifact):**
```bash
cd backend
python -m src.evals.run_evals
# Outputs Markdown table + saves backend/data/eval_results.json
```

---

## 5) Quickstart

### Prerequisites
- **Docker + Docker Compose** (recommended)
- **Python 3.11+** (local backend dev)
- **Node.js 20+** (local frontend dev)
- **Google AI Studio API key** (`GOOGLE_API_KEY`) for Gemini chat + embeddings

### Option A — 1-Command Docker Setup (Recommended)
1. Configure environment:
   ```powershell
   Copy-Item .env.example .env
   # Edit .env and set GOOGLE_API_KEY=your-google-ai-studio-api-key
   ```
2. Build and start the full stack:
   ```bash
   docker compose up --build
   ```
3. Open:
   - Frontend (3-Column Ops Console): **http://localhost:3000**
   - Backend API docs (Swagger): **http://localhost:8000/docs**
   - Health check: **http://localhost:8000/api/v1/health**

> Docker stack includes: `frontend`, `backend`, `postgres` (pgvector), `redis`.

### Option B — Local Development Setup

#### 1) Start infrastructure (Postgres + Redis)
```bash
docker compose up -d postgres redis
```

#### 2) Configure env
```powershell
Copy-Item .env.example .env
# Set GOOGLE_API_KEY in .env
```

#### 3) Run backend (FastAPI)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"

# Windows (recommended; uses the app's WindowsSelectorEventLoopPolicy for psycopg async compatibility)
python -m src.main

# Linux/macOS
uvicorn src.main:app --host 0.0.0.0 --port 8000
```

#### 4) Run frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```
Open **http://localhost:3000**.

### 1-Click Demo Mode (What to click in the UI)
1. Open **http://localhost:3000**.
2. In the left panel, click **“1-Click Load Policy PDF”** (ingests `Enterprise_Refund_and_SLA_Policy.pdf` into pgvector).
3. Click one of the **1-Click Demo Scenarios**:
   - **Policy Lookup (RAG + Citations)** — asks an SLA/refund question and returns grounded evidence with `[Page X]` citations.
   - **Low-Risk CRM Check** — reads customer/order data from PostgreSQL.
   - **High-Risk Refund (Triggers HITL Gate)** — attempts a refund/email workflow; execution pauses in the **HITL Approval Queue**.
4. In the right panel, review the pending tool call JSON and click **Approve & Execute** (or **Reject**).
5. Watch the **Live Execution Trace & Cost Inspector** update latency/tokens/estimated USD cost.

### Useful API Endpoints
- `GET /api/v1/health` — Postgres + Redis health
- `POST /api/v1/rag/load-demo-policy` — ingest bundled demo policy PDF
- `POST /api/v1/rag/search` — hybrid retrieval + rerank (JSON)
- `POST /api/v1/agent/stream` — SSE agent stream (`trace`, `approval_required`, `answer`, `metrics`, `done`)
- `GET /api/v1/agent/approvals` / `POST /api/v1/agent/approve` — HITL control plane
- `GET /api/v1/crm/overview` / `POST /api/v1/crm/reset` — demo CRM data

---

## 6) Project Directory Structure

```text
opsflow-ai-agentic-engine/
├── backend/
│   ├── src/
│   │   ├── agent/                 # LangGraph state, tools, graph, Postgres checkpointer
│   │   ├── api/                   # FastAPI routes (RAG, agent SSE/HITL, CRM, health)
│   │   ├── core/                  # config, DB models/session, Redis client, observability
│   │   ├── evals/                 # golden dataset, LLM-as-judge, eval runner
│   │   ├── rag/                   # ingestion, chunking, hybrid search, reranking, schemas
│   │   └── main.py                # FastAPI app factory + lifespan wiring
│   ├── scripts/
│   │   ├── init_db.sql            # pgvector extension + seeded CRM demo data
│   │   └── generate_sample_policy.py
│   ├── data/
│   │   ├── sample_docs/           # demo Enterprise Refund & SLA Policy PDF
│   │   └── eval_results.json      # generated benchmark artifact (after eval run)
│   ├── tests/                     # unit + integration tests (RAG, HITL, API)
│   ├── Dockerfile
│   └── pyproject.toml
├── frontend/
│   ├── src/
│   │   ├── app/                   # Next.js App Router (layout/page/globals)
│   │   ├── components/            # 3-column dashboard UI components
│   │   └── lib/                   # API client + SSE stream parsing
│   ├── Dockerfile
│   └── package.json
├── .github/workflows/ci.yml       # Ruff + Pytest + Docker build checks
├── docker-compose.yml             # postgres + redis + backend + frontend
├── .env.example
└── README.md
```

---

## 7) Tech Stack

**Frontend**
- Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Lucide Icons
- Real-time SSE client for agent streaming and approval workflow UX

**Backend / Agent**
- FastAPI (SSE gateway), Pydantic v2, SQLAlchemy (async), LangGraph, LangChain
- Google Gemini (`gemini-3.5-flash-lite`) for reasoning + `models/gemini-embedding-001` for embeddings (768-dim Matryoshka truncation)

**Data / Retrieval / Infra**
- PostgreSQL 16 + `pgvector` (semantic vectors) + PostgreSQL FTS/`tsvector` (lexical search)
- Redis (semantic response cache / lightweight rate limiting)
- FlashRank reranker (`ms-marco-TinyBERT-L-2-v2`)
- Docker / Docker Compose, GitHub Actions CI, Pytest, Ruff

---

## 8) Security & Production Notes

- **Secrets**: never commit real API keys; use `.env` locally and a secret manager in production.
- **Action safety**: sensitive tools are isolated and approval-gated (`interrupt_before`) before execution.
- **Auditability**: persist and review `audit_logs` for latency, token usage, cost, and action outcomes.
- **Schema bootstrap**: `init_models()` is provided for local/demo startup; use migrations for production schema evolution.
- **Vector dimension alignment**: embeddings are configured for Gemini `models/gemini-embedding-001` with 768-dim Matryoshka truncation (stored in `Vector(768)`); if you change embedding models/dimensions, migrate vector column dimensions accordingly.

---

## Enterprise Adaptation & Production Use Cases

This architecture is designed for production enterprise workflows where grounded answers, controlled automation, and operational visibility are required:
- **RAG that can be trusted** (hybrid retrieval + reranking + citations)
- **Agent workflows that can be controlled** (stateful HITL approvals)
- **Systems that can be operated** (SSE observability + cost/latency tracing + Docker/CI)

The modular design adapts cleanly to common enterprise domains:
- **HR Ops:** policy Q&A, employee request triage, and approval-gated HR actions
- **Finance Ops:** refund/reconciliation workflows with policy checks and human approval controls
- **Compliance:** evidence-backed policy responses with auditable traces and citation trails
- **Customer Support:** CRM-aware assistance with grounded responses and safe action execution
- **RevOps:** controlled quote/order operations with workflow state, approvals, and auditability
