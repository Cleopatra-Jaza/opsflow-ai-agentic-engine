const API_URL = process.env["NEXT_PUBLIC_API_URL"] || "http://127.0.0.1:8000";

const DEMO_MODE = process.env["NEXT_PUBLIC_DEMO_MODE"] === "true";
const DEMO_RETRY_MS = 4000;
let demoFallback = DEMO_MODE;
let demoFallbackAt = 0;

export const DEMO_FALLBACK_EVENT = "opsflow:demo-fallback";

export function isDemoFallback(): boolean {
  return demoActive();
}

function demoActive(): boolean {
  return DEMO_MODE || (demoFallback && Date.now() - demoFallbackAt < DEMO_RETRY_MS);
}

function setDemoFallback(value: boolean): void {
  if (value) demoFallbackAt = Date.now();
  if (demoFallback === value) return;
  demoFallback = value;
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(DEMO_FALLBACK_EVENT));
}

function isNetworkError(err: unknown): boolean {
  return err instanceof TypeError && /failed to fetch/i.test(err.message);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function base64UrlEncode(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

type MockUser = { user_id: string; tenant_id: TenantId; role: "support_agent" | "finance_admin" };

function createMockJwt(user: MockUser): string {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.user_id,
      tenant_id: user.tenant_id,
      role: user.role,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      demo: true,
    })
  );
  return `${header}.${payload}.mock-signature`;
}

function mockAuthState(user: MockUser): AuthState {
  return { access_token: createMockJwt(user), token_type: "bearer", user };
}

function roleForEmail(email: string): "support_agent" | "finance_admin" {
  return /agent@/i.test(email) ? "support_agent" : "finance_admin";
}

function emailForRole(role: "support_agent" | "finance_admin"): string {
  return role === "finance_admin" ? "admin@opsflow.ai" : "agent@opsflow.ai";
}

export type UserRole = "agent" | "admin";
export type TenantId = "default-org" | "acme-corp" | "globex-inc";

export const ROLE_STORAGE_KEY = "opsflow_user_role";
export const ROLE_EVENT = "opsflow:role-changed";
export const TENANT_STORAGE_KEY = "opsflow_tenant_id";
export const TENANT_EVENT = "opsflow:tenant-changed";
export const AUTH_EVENT = "opsflow:auth-changed";
export const TOKEN_STORAGE_KEY = "opsflow_access_token";
export const USER_EMAIL_STORAGE_KEY = "opsflow_user_email";

export const TENANT_OPTIONS: Array<{ id: TenantId; label: string }> = [
  { id: "default-org", label: "Default Org" },
  { id: "acme-corp", label: "Acme Corp" },
  { id: "globex-inc", label: "Globex Inc" },
];

type AuthState = { access_token: string; token_type: string; user: { user_id: string; tenant_id: TenantId; role: "support_agent" | "finance_admin" } };

function normalizeUiRole(role: string | null | undefined): UserRole {
  return role === "agent" || role === "support_agent" ? "agent" : "admin";
}
function toApiRole(role: UserRole): "support_agent" | "finance_admin" {
  return role === "admin" ? "finance_admin" : "support_agent";
}
function normalizeTenantId(v: string | null | undefined): TenantId {
  if (v === "acme-corp" || v === "globex-inc" || v === "default-org") return v;
  return "default-org";
}

export function getUserRole(): UserRole {
  if (typeof window === "undefined") return "admin";
  return normalizeUiRole(window.localStorage.getItem(ROLE_STORAGE_KEY));
}
export function getTenantId(): TenantId {
  if (typeof window === "undefined") return "default-org";
  return normalizeTenantId(window.localStorage.getItem(TENANT_STORAGE_KEY));
}
export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}
export function getUserEmail(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(USER_EMAIL_STORAGE_KEY) || "";
}

function dispatchAuthState() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(ROLE_EVENT, { detail: getUserRole() }));
  window.dispatchEvent(new CustomEvent(TENANT_EVENT, { detail: getTenantId() }));
  window.dispatchEvent(new Event(AUTH_EVENT));
}

function setLocalAuth(state: AuthState) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_STORAGE_KEY, state.access_token);
  window.localStorage.setItem(TENANT_STORAGE_KEY, normalizeTenantId(state.user.tenant_id));
  window.localStorage.setItem(ROLE_STORAGE_KEY, normalizeUiRole(state.user.role));
  const rawId = (state.user.user_id || "").trim();
  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawId);
  const email = looksLikeEmail ? rawId : state.user.role === "finance_admin" ? "admin@opsflow.ai" : "agent@opsflow.ai";
  window.localStorage.setItem(USER_EMAIL_STORAGE_KEY, email);
}

function mockAuthFor(tenantId: TenantId, role: UserRole): AuthState {
  const apiRole = toApiRole(role);
  return mockAuthState({ user_id: emailForRole(apiRole), tenant_id: normalizeTenantId(tenantId), role: apiRole });
}

export async function demoLogin(tenantId: TenantId = getTenantId(), role: UserRole = getUserRole()): Promise<AuthState> {
  if (demoActive()) {
    const state = mockAuthFor(tenantId, role);
    setLocalAuth(state);
    dispatchAuthState();
    return state;
  }
  try {
    const res = await fetch(`${API_URL}/api/v1/auth/demo-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenant_id: tenantId, role: toApiRole(role) }),
    });
    if (!res.ok) {
      let detail = `Demo login failed (${res.status})`;
      try { const body = (await res.clone().json()) as { detail?: unknown }; if (typeof body?.detail === "string") detail = body.detail; } catch {}
      throw new Error(detail);
    }
    const data = (await res.json()) as AuthState;
    setLocalAuth(data);
    dispatchAuthState();
    if (!DEMO_MODE) setDemoFallback(false);
    return data;
  } catch (err) {
    if (isNetworkError(err)) {
      setDemoFallback(true);
      const state = mockAuthFor(tenantId, role);
      setLocalAuth(state);
      dispatchAuthState();
      return state;
    }
    throw err;
  }
}

export async function login(email: string, password: string, tenantId: TenantId = getTenantId()): Promise<AuthState> {
  if (demoActive()) {
    const state = mockAuthState({ user_id: email, tenant_id: normalizeTenantId(tenantId), role: roleForEmail(email) });
    setLocalAuth(state);
    dispatchAuthState();
    return state;
  }
  try {
    const res = await fetch(`${API_URL}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, tenant_id: tenantId }),
    });
    if (!res.ok) {
      let detail = `Login failed (${res.status})`;
      try {
        const body = (await res.clone().json()) as { detail?: unknown };
        if (typeof body?.detail === "string") detail = body.detail;
      } catch {}
      throw new Error(detail);
    }
    const data = (await res.json()) as AuthState;
    setLocalAuth(data);
    dispatchAuthState();
    if (!DEMO_MODE) setDemoFallback(false);
    return data;
  } catch (err) {
    if (isNetworkError(err)) {
      setDemoFallback(true);
      const state = mockAuthState({ user_id: email, tenant_id: normalizeTenantId(tenantId), role: roleForEmail(email) });
      setLocalAuth(state);
      dispatchAuthState();
      return state;
    }
    throw err;
  }
}

export async function ensureAuth(): Promise<void> {
  if (getAccessToken()) return;
  await demoLogin(getTenantId(), getUserRole());
}

export async function setUserRole(role: UserRole): Promise<void> {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ROLE_STORAGE_KEY, role);
  await demoLogin(getTenantId(), role);
}

export async function setTenantId(tenantId: TenantId): Promise<void> {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TENANT_STORAGE_KEY, tenantId);
  await demoLogin(tenantId, getUserRole());
}

function authHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra || {});
  const token = getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  // keep compatibility headers during transition (backend ignores them now)
  headers.set("X-User-Role", getUserRole());
  headers.set("X-Tenant-ID", getTenantId());
  return headers;
}

async function apiFetchRaw(path: string, options?: RequestInit): Promise<Response> {
  await ensureAuth();
  let res = await fetch(`${API_URL}${path}`, { ...options, headers: authHeaders({ ...(options?.headers || {}) }) });
  if (res.status === 401) {
    // token expired/missing; refresh demo token once
    await demoLogin(getTenantId(), getUserRole());
    res = await fetch(`${API_URL}${path}`, { ...options, headers: authHeaders({ ...(options?.headers || {}) }) });
  }
  return res;
}

export type HealthStatus = { status: string; postgres: string; redis: string; };
export type Customer = { id: number; name: string; email: string; tier: string; account_status: string; created_at: string; };
export type Order = { id: number; customer_id: number; product_name: string; amount_usd: number; status: string; refund_eligible: boolean; created_at: string; };
export type CrmOverview = { customers: Customer[]; orders: Order[]; };
export type IngestionResponse = { filename: string; total_pages: number; total_chunks: number; latency_ms: number; status: string; document_id?: number | null; };
export type DocumentIngestionStatus = { id: number; filename: string; status: "processing" | "ready" | "failed" | string; total_pages: number; total_chunks: number; chunk_count?: number; error_message?: string | null; created_at?: string | null; updated_at?: string | null; };
export type RetrievedChunk = { id: number; filename: string; page_number: number; section_header: string; content: string; vector_score: number; bm25_score: number; rrf_score: number; rerank_score: number; citation: string; };
export type SearchResponse = { query: string; latency_ms: number; total_candidates: number; results: RetrievedChunk[]; };
export type ApprovalItem = { thread_id: string; next: string[]; pending_actions: Array<{ tool_name: string; tool_args: Record<string, unknown>; tool_call_id: string; }>; slack_alert?: { status?: string; reason?: string; http_status?: number; error?: string; payload?: Record<string, unknown>; response_text?: string } | null; };
export type ApprovalListResponse = { count: number; approvals: ApprovalItem[]; };
export type TraceEntry = { id: number; thread_id: string | null; step_name: string; latency_ms: number; prompt_tokens: number; completion_tokens: number; estimated_cost_usd: number; status: string; metadata: Record<string, unknown> | null; created_at: string; };
export type TracesResponse = { count: number; traces: TraceEntry[]; };
export type TenantBudgetStatus = { tenant_id: string; monthly_budget_usd: number; month_to_date_spend_usd: number; remaining_usd: number; exceeded: boolean; };
export type AgentEvent =
  | { type: "trace"; node: string; detail: string; latency_ms: number }
  | { type: "approval_required"; thread_id: string; tool_name: string; tool_args: Record<string, unknown>; reason: string }
  | { type: "answer"; content: string; citations: Array<{ citation: string; page_number: number; section_header: string | null; filename: string }> }
  | { type: "metrics"; latency_ms: number; tokens: number; estimated_cost_usd: number }
  | { type: "token"; content: string }
  | { type: "done" }
  | { type: "error"; message: string };

async function apiFetch<T>(path: string, options?: RequestInit, fallback?: T): Promise<T> {
  try {
    const headers = { "Content-Type": "application/json", ...(options?.headers || {}) } as Record<string, string>;
    const res = await apiFetchRaw(path, { ...options, headers });
    if (!res.ok) {
      if (fallback !== undefined) return fallback;
      let detail = `API ${path} failed: ${res.status}`;
      try {
        const body = (await res.json()) as { detail?: unknown; message?: unknown };
        if (typeof body?.detail === "string" && body.detail.trim()) detail = body.detail;
        else if (typeof body?.message === "string" && body.message.trim()) detail = body.message;
      } catch {}
      throw new Error(detail);
    }
    if (!DEMO_MODE) setDemoFallback(false);
    return (await res.json()) as T;
  } catch (err) {
    if (isNetworkError(err)) {
      setDemoFallback(true);
      if (fallback !== undefined) return fallback;
      throw err;
    }
    if (fallback !== undefined) return fallback;
    if (err instanceof Error && err.message && !err.message.startsWith("Failed to fetch")) throw err;
    throw new Error(`Backend unreachable (${API_URL}). Is the API running?`);
  }
}

async function demoOrFetch<T>(path: string, options: RequestInit | undefined, mock: T): Promise<T> {
  if (demoActive()) {
    setDemoFallback(true);
    return mock;
  }
  try {
    return await apiFetch<T>(path, options, mock);
  } catch (err) {
    if (isNetworkError(err) || demoFallback) {
      setDemoFallback(true);
      return mock;
    }
    throw err;
  }
}

const OFFLINE_HEALTH: HealthStatus = { status: "offline", postgres: "offline", redis: "offline" };
const EMPTY_CRM: CrmOverview = { customers: [], orders: [] };
const EMPTY_APPROVALS: ApprovalListResponse = { count: 0, approvals: [] };
const EMPTY_TRACES: TracesResponse = { count: 0, traces: [] };

const MOCK_DOCUMENTS: DocumentIngestionStatus[] = [
  {
    id: 1,
    filename: "Acme_Enterprise_Policy_v4.pdf",
    status: "ready",
    total_pages: 42,
    total_chunks: 18,
    chunk_count: 18,
    created_at: "2026-12-18T09:12:00Z",
    updated_at: "2026-12-18T09:14:02Z",
  },
  {
    id: 2,
    filename: "Global_SLA_and_Escalation.pdf",
    status: "ready",
    total_pages: 12,
    total_chunks: 7,
    chunk_count: 7,
    created_at: "2026-12-10T14:03:00Z",
    updated_at: "2026-12-10T14:05:41Z",
  },
  {
    id: 3,
    filename: "Q4_Invoice_Register.pdf",
    status: "ready",
    total_pages: 8,
    total_chunks: 4,
    chunk_count: 4,
    created_at: "2026-12-02T11:40:00Z",
    updated_at: "2026-12-02T11:42:10Z",
  },
];

const MOCK_CRM: CrmOverview = {
  customers: [
    { id: 1, name: "Acme Corporation", email: "enterprise@acme.com", tier: "Enterprise", account_status: "active", created_at: "2025-03-14T09:00:00Z" },
    { id: 2, name: "Globex Industries", email: "procurement@globex.com", tier: "Strategic", account_status: "active", created_at: "2025-06-02T13:30:00Z" },
    { id: 3, name: "Initech Labs", email: "ops@initech.com", tier: "Enterprise", account_status: "active", created_at: "2025-09-21T16:15:00Z" },
    { id: 4, name: "Umbrella Logistics", email: "billing@umbrella.com", tier: "Professional", account_status: "active", created_at: "2026-01-08T10:05:00Z" },
  ],
  orders: [
    { id: 1001, customer_id: 1, product_name: "Enterprise Support Plan", amount_usd: 12500, status: "paid", refund_eligible: true, created_at: "2026-11-02T12:00:00Z" },
    { id: 1002, customer_id: 2, product_name: "Cloud Migration Credits", amount_usd: 4800, status: "refund_pending", refund_eligible: true, created_at: "2026-11-18T15:45:00Z" },
    { id: 1003, customer_id: 3, product_name: "Data Enrichment Add-on", amount_usd: 1250, status: "paid", refund_eligible: false, created_at: "2026-12-01T09:20:00Z" },
    { id: 1004, customer_id: 4, product_name: "Logistics API Tier", amount_usd: 3600, status: "paid", refund_eligible: true, created_at: "2026-12-14T17:10:00Z" },
  ],
};

const MOCK_BUDGET: TenantBudgetStatus = {
  tenant_id: "default-org",
  monthly_budget_usd: 10,
  month_to_date_spend_usd: 1.42,
  remaining_usd: 8.58,
  exceeded: false,
};

const MOCK_PENDING_APPROVALS: ApprovalItem[] = [];

const MOCK_TRACES: TracesResponse = {
  count: 6,
  traces: [
    { id: 106, thread_id: "demo-thread", step_name: "agent", latency_ms: 1842, prompt_tokens: 412, completion_tokens: 186, estimated_cost_usd: 0.0124, status: "ok", metadata: null, created_at: "2026-12-20T10:12:04Z" },
    { id: 105, thread_id: "demo-thread", step_name: "hybrid_rag", latency_ms: 412, prompt_tokens: 260, completion_tokens: 0, estimated_cost_usd: 0.0018, status: "ok", metadata: null, created_at: "2026-12-20T10:12:03Z" },
    { id: 104, thread_id: "demo-thread", step_name: "guardrails", latency_ms: 38, prompt_tokens: 80, completion_tokens: 0, estimated_cost_usd: 0.0002, status: "ok", metadata: null, created_at: "2026-12-20T10:12:03Z" },
    { id: 103, thread_id: "demo-thread", step_name: "agent", latency_ms: 1620, prompt_tokens: 388, completion_tokens: 164, estimated_cost_usd: 0.0111, status: "ok", metadata: null, created_at: "2026-12-20T09:58:41Z" },
    { id: 102, thread_id: "demo-thread", step_name: "hybrid_rag", latency_ms: 386, prompt_tokens: 244, completion_tokens: 0, estimated_cost_usd: 0.0017, status: "ok", metadata: null, created_at: "2026-12-20T09:58:40Z" },
    { id: 101, thread_id: "demo-thread", step_name: "guardrails", latency_ms: 41, prompt_tokens: 76, completion_tokens: 0, estimated_cost_usd: 0.0002, status: "ok", metadata: null, created_at: "2026-12-20T09:58:40Z" },
  ],
};

export async function getHealth(): Promise<HealthStatus> {
  if (demoActive()) return { status: "ok", postgres: "ok", redis: "ok" };
  return apiFetch<HealthStatus>("/api/v1/health", undefined, OFFLINE_HEALTH);
}
export async function resetCrm(): Promise<{ status: string; customers: number; orders: number }> {
  if (demoActive()) return { status: "reset", customers: MOCK_CRM.customers.length, orders: MOCK_CRM.orders.length };
  return apiFetch<{ status: string; customers: number; orders: number }>("/api/v1/crm/reset", { method: "POST" }, { status: "offline", customers: 0, orders: 0 });
}
export async function getCrmOverview(): Promise<CrmOverview> {
  return demoOrFetch<CrmOverview>("/api/v1/crm/overview", undefined, MOCK_CRM);
}

export async function loadDemoPolicy(): Promise<IngestionResponse> {
  if (demoActive()) {
    return { filename: "Acme_Enterprise_Policy_v4.pdf", total_pages: 42, total_chunks: 18, latency_ms: 640, status: "ready", document_id: 1 };
  }
  try {
    const res = await apiFetchRaw("/api/v1/rag/load-demo-policy", { method: "POST" });
    if (!res.ok) {
      let detail = `Load demo policy failed (${res.status})`;
      try { const body = (await res.json()) as { detail?: unknown; message?: unknown }; if (typeof body?.detail === "string" && body.detail.trim()) detail = body.detail; else if (typeof body?.message === "string" && body.message.trim()) detail = body.message; } catch {}
      return { filename: "Enterprise_Refund_and_SLA_Policy.pdf", total_pages: 0, total_chunks: 0, latency_ms: 0, status: `error: ${detail}` };
    }
    return (await res.json()) as IngestionResponse;
  } catch {
    return { filename: "unavailable", total_pages: 0, total_chunks: 0, latency_ms: 0, status: "offline" };
  }
}

export async function uploadPdf(file: File): Promise<IngestionResponse> {
  if (demoActive()) {
    const id = 9000 + MOCK_DOCUMENTS.length;
    const now = new Date().toISOString();
    MOCK_DOCUMENTS.unshift({ id, filename: file.name, status: "ready", total_pages: 12, total_chunks: 18, chunk_count: 18, created_at: now, updated_at: now });
    return { filename: file.name, total_pages: 12, total_chunks: 18, latency_ms: 842, status: "ready", document_id: id };
  }
  const form = new FormData();
  form.append("file", file);
  try {
    const res = await apiFetchRaw("/api/v1/rag/upload", { method: "POST", body: form });
    if (!res.ok) return { filename: file.name, total_pages: 0, total_chunks: 0, latency_ms: 0, status: `error_${res.status}` };
    return (await res.json()) as IngestionResponse;
  } catch {
    return { filename: file.name, total_pages: 0, total_chunks: 0, latency_ms: 0, status: "offline" };
  }
}

export async function getDocumentStatuses(): Promise<DocumentIngestionStatus[]> {
  if (demoActive()) return MOCK_DOCUMENTS;
  return demoOrFetch<DocumentIngestionStatus[]>("/api/v1/rag/documents", undefined, MOCK_DOCUMENTS);
}
export async function getDocumentStatus(documentId: number): Promise<DocumentIngestionStatus | null> {
  const mock = MOCK_DOCUMENTS.find((doc) => doc.id === documentId) ?? null;
  if (demoActive()) return mock;
  return demoOrFetch<DocumentIngestionStatus | null>(`/api/v1/rag/documents/${documentId}`, undefined, mock);
}
export async function deleteDocument(documentId: number): Promise<void> {
  const res = await apiFetchRaw(`/api/v1/rag/documents/${documentId}`, { method: "DELETE" });
  if (!res.ok) {
    let detail = `Delete document failed (${res.status})`;
    try {
      const body = (await res.clone().json()) as { detail?: unknown };
      if (typeof body?.detail === "string") detail = body.detail;
    } catch {}
    throw new Error(detail);
  }
}
export type IntegrationStatus = { slack_configured: boolean; mode: "live" | "simulated"; tenant_id?: string; };
export async function getIntegrationStatus(): Promise<IntegrationStatus> {
  if (demoActive()) return { slack_configured: false, mode: "simulated", tenant_id: getTenantId() };
  return apiFetch<IntegrationStatus>("/api/v1/integrations/status", undefined, { slack_configured: false, mode: "simulated" });
}
export async function searchRag(query: string, topK?: number, topN?: number): Promise<SearchResponse> { return apiFetch<SearchResponse>("/api/v1/rag/search", { method: "POST", body: JSON.stringify({ query, top_k: topK, top_n: topN }) }, { query, latency_ms: 0, total_candidates: 0, results: [] }); }

const MOCK_ANSWER =
  "Understood. Based on the Acme Enterprise Policy, this request follows the standard escalation path. Refunds above $500 require a second finance approval before execution, and customer emails are routed through the compliance review queue. [Acme_Enterprise_Policy_v4.pdf §4.2]";

const MOCK_RESUME_ANSWER =
  "Approved. The refund has been queued for execution after finance_admin review, and the customer notification will be sent through the compliance gateway. The audit trace now records the approver, timestamp, and decision. [Acme_Enterprise_Policy_v4.pdf §4.2]";

function mockCitation() {
  return [{ citation: "[Acme_Enterprise_Policy_v4.pdf §4.2]", page_number: 4, section_header: "Refunds & Escalations", filename: "Acme_Enterprise_Policy_v4.pdf" }];
}

function splitTokens(text: string): string[] {
  return text.split(/(\s+)/).filter((part) => part.length > 0);
}

async function simulateAgentStream(
  message: string,
  threadId: string | undefined,
  onEvent: (event: AgentEvent) => void,
  onDone?: () => void
): Promise<void> {
  const sensitive = /refund|email/i.test(message);
  const toolName = /email/i.test(message) ? "send_email" : "refund";
  const thread = threadId ?? "demo-thread";

  onEvent({ type: "trace", node: "guardrails", detail: "PII redaction + prompt-injection scan passed", latency_ms: 38 });
  await sleep(140);
  onEvent({ type: "trace", node: "hybrid_rag", detail: "Retrieved 12 candidates from Acme_Enterprise_Policy_v4.pdf", latency_ms: 214 });
  await sleep(220);

  if (sensitive) {
    const args = { action: toolName, amount_usd: 750, note: "Cloud demo request" };
    MOCK_PENDING_APPROVALS.unshift({
      thread_id: thread,
      next: ["execute"],
      pending_actions: [{ tool_name: toolName, tool_args: args, tool_call_id: `mock-${thread}` }],
      slack_alert: { status: "simulated", reason: "Demo mode: no webhook configured" },
    });
    onEvent({ type: "approval_required", thread_id: thread, tool_name: toolName, tool_args: args, reason: "Sensitive customer action requires finance_admin approval" });
    onDone?.();
    return;
  }

  let full = "";
  for (const chunk of splitTokens(MOCK_ANSWER)) {
    full += chunk;
    onEvent({ type: "token", content: full });
    await sleep(26);
  }
  onEvent({ type: "metrics", latency_ms: 2431, tokens: 612, estimated_cost_usd: 0.0184 });
  onEvent({ type: "answer", content: MOCK_ANSWER, citations: mockCitation() });
  onEvent({ type: "done" });
  onDone?.();
}

export async function streamAgent(message: string, threadId: string | undefined, onEvent: (event: AgentEvent) => void, onDone?: () => void): Promise<void> {
  if (demoActive()) {
    await simulateAgentStream(message, threadId, onEvent, onDone);
    return;
  }
  const body = JSON.stringify({ message, thread_id: threadId, use_cache: true });
  let res: Response;
  try {
    res = await apiFetchRaw("/api/v1/agent/stream", { method: "POST", headers: { "Content-Type": "application/json" }, body });
  } catch (err) {
    if (isNetworkError(err)) {
      setDemoFallback(true);
      await simulateAgentStream(message, threadId, onEvent, onDone);
      return;
    }
    onEvent({ type: "error", message: `Backend unreachable (${API_URL}). Start the API to enable streaming.` }); onDone?.(); return;
  }
  if (!res.ok || !res.body) {
    let detail = `Agent stream unavailable (${res.status || "no body"}).`;
    try { const errBody = (await res.clone().json()) as { detail?: unknown }; if (typeof errBody?.detail === "string" && errBody.detail.trim()) detail = errBody.detail; } catch {}
    onEvent({ type: "error", message: detail }); onDone?.(); return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line.startsWith("data: ")) {
          try {
            const event = JSON.parse(line.slice(6)) as AgentEvent;
            onEvent(event);
            if (event.type === "done") { onDone?.(); return; }
          } catch {}
        }
      }
    }
  } catch {
    onEvent({ type: "error", message: "Stream interrupted. Backend may be restarting." });
  } finally {
    reader.releaseLock();
  }
  onDone?.();
}

export async function getApprovals(): Promise<ApprovalListResponse> {
  if (demoActive()) return { count: MOCK_PENDING_APPROVALS.length, approvals: [...MOCK_PENDING_APPROVALS] };
  return demoOrFetch<ApprovalListResponse>("/api/v1/agent/approvals", undefined, { count: MOCK_PENDING_APPROVALS.length, approvals: [...MOCK_PENDING_APPROVALS] });
}

export const getBudget = getTenantBudget;
export const getDocuments = getDocumentStatuses;
export const getIntegrationsStatus = getIntegrationStatus;

async function simulateApproval(
  threadId: string,
  approved: boolean,
  onEvent?: (event: AgentEvent) => void
): Promise<{ status: string }> {
  const index = MOCK_PENDING_APPROVALS.findIndex((item) => item.thread_id === threadId);
  if (index >= 0) MOCK_PENDING_APPROVALS.splice(index, 1);
  if (!approved) {
    onEvent?.({ type: "done" });
    return { status: "rejected" };
  }
  onEvent?.({ type: "trace", node: "orchestrator", detail: "Approval accepted by finance_admin; resuming workflow", latency_ms: 96 });
  await sleep(160);
  let full = "";
  for (const chunk of splitTokens(MOCK_RESUME_ANSWER)) {
    full += chunk;
    onEvent?.({ type: "token", content: full });
    await sleep(26);
  }
  onEvent?.({ type: "metrics", latency_ms: 1980, tokens: 486, estimated_cost_usd: 0.0132 });
  onEvent?.({ type: "answer", content: MOCK_RESUME_ANSWER, citations: mockCitation() });
  onEvent?.({ type: "done" });
  return { status: "approved" };
}

export async function approveAction(threadId: string, approved: boolean, reviewerNote?: string, onEvent?: (event: AgentEvent) => void): Promise<{ status: string }> {
  if (demoActive()) return simulateApproval(threadId, approved, onEvent);
  try {
    const res = await apiFetchRaw("/api/v1/agent/approve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ thread_id: threadId, approved, reviewer_note: reviewerNote }) });
    if (!res.ok || !res.body) {
      let detail = `Approval request failed (${res.status}).`;
      try { const body = (await res.clone().json()) as { detail?: unknown }; if (typeof body?.detail === "string" && body.detail.trim()) detail = body.detail; } catch {}
      onEvent?.({ type: "error", message: detail }); return { status: "error" };
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let sawError = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(line.slice(6)) as AgentEvent;
            if (event.type === "error") sawError = true;
            onEvent?.(event);
          } catch {}
        }
      }
    } finally { reader.releaseLock(); }
    return { status: sawError ? "error" : (approved ? "approved" : "rejected") };
  } catch (err) {
    if (isNetworkError(err)) {
      setDemoFallback(true);
      return simulateApproval(threadId, approved, onEvent);
    }
    return { status: "offline" };
  }
}

export async function getTraces(limit?: number): Promise<TracesResponse> {
  if (demoActive()) return MOCK_TRACES;
  const params = limit ? `?limit=${limit}` : "";
  return demoOrFetch<TracesResponse>(`/api/v1/agent/traces${params}`, undefined, MOCK_TRACES);
}

export async function exportAuditCsv(): Promise<void> {
  const res = await apiFetchRaw("/api/v1/audit/export");
  if (!res.ok) {
    let detail = `Audit export failed (${res.status})`;
    try {
      const body = (await res.clone().json()) as { detail?: unknown };
      if (typeof body?.detail === "string" && body.detail.trim()) detail = body.detail;
    } catch {}
    throw new Error(detail);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "compliance_audit_logs.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function buildSamplePdf(): Blob {
  const lines = [
    "OpsFlow AI - Sample Compliance Report (Cloud Demo Mode)",
    "Tenant: default-org",
    `Generated: ${new Date().toISOString()}`,
    "",
    "1. Governance controls",
    "   - PII redaction shield active before LLM processing",
    "   - Prompt-injection guardrails active",
    "   - Per-tenant FinOps budget gate active",
    "   - Hybrid RAG retrieval with page-level citations",
    "",
    "2. HITL approval queue",
    "   - Sensitive actions pause for finance_admin review",
    "   - Audit trail records approve/reject decisions",
    "",
    "3. Audit summary",
    "   - Execution traces and step costs are tenant-scoped",
    "   - Export endpoints require a valid JWT",
    "",
    "This client-side sample PDF was generated because the API endpoint is unreachable.",
  ];
  const escapePdf = (value: string) => value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const content = lines
    .map((line, index) => `BT /F1 ${line.startsWith("   ") ? 10 : 14} Tf 56 ${760 - index * 24} Td (${escapePdf(line)}) Tj ET`)
    .join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefPosition = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((offset) => {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPosition}\n%%EOF`;
  return new Blob([pdf], { type: "application/pdf" });
}

async function downloadPdfOrFallback(path: string, filename: string, sampleFilename: string): Promise<void> {
  try {
    const res = await apiFetchRaw(path);
    if (!res.ok) {
      let detail = `PDF export failed (${res.status})`;
      try {
        const body = (await res.clone().json()) as { detail?: unknown };
        if (typeof body?.detail === "string" && body.detail.trim()) detail = body.detail;
      } catch {}
      throw new Error(detail);
    }
    downloadBlob(await res.blob(), filename);
  } catch (err) {
    if (isNetworkError(err) || demoActive()) {
      setDemoFallback(true);
      downloadBlob(buildSamplePdf(), sampleFilename);
      return;
    }
    throw err;
  }
}

export async function exportAuditPdf(filename = "opsflow-audit-report.pdf"): Promise<void> {
  await downloadPdfOrFallback("/api/v1/audit/export/pdf", filename, "opsflow-compliance-report.pdf");
}

export async function exportCompliancePdf(): Promise<void> {
  await downloadPdfOrFallback("/api/v1/audit/export/compliance-pdf", "opsflow-compliance-report.pdf", "opsflow-compliance-report.pdf");
}

export async function getTenantBudget(): Promise<TenantBudgetStatus | null> {
  if (demoActive()) return MOCK_BUDGET;
  return demoOrFetch<TenantBudgetStatus | null>("/api/v1/tenants/budget", undefined, MOCK_BUDGET);
}

export async function setTenantBudget(monthlyBudgetUsd: number): Promise<TenantBudgetStatus | null> {
  if (demoActive()) {
    const budget: TenantBudgetStatus = {
      ...MOCK_BUDGET,
      monthly_budget_usd: monthlyBudgetUsd,
      remaining_usd: Math.max(0, monthlyBudgetUsd - MOCK_BUDGET.month_to_date_spend_usd),
      exceeded: MOCK_BUDGET.month_to_date_spend_usd > monthlyBudgetUsd,
    };
    return budget;
  }
  return apiFetch<TenantBudgetStatus | null>(
    "/api/v1/tenants/budget",
    { method: "POST", body: JSON.stringify({ monthly_budget_usd: monthlyBudgetUsd }) },
    null
  );
}
