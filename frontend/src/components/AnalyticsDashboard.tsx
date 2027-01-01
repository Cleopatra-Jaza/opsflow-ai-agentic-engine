"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  FileText,
  Lock,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  TriangleAlert,
  Zap,
} from "lucide-react";
import {
  exportCompliancePdf,
  getApprovals,
  getDocumentStatuses,
  getIntegrationStatus,
  getTraces,
  getTenantBudget,
  type ApprovalItem,
  type DocumentIngestionStatus,
  type TraceEntry,
} from "@/lib/api";

type Budget = {
  tenant_id?: string;
  monthly_budget_usd: number;
  month_to_date_spend_usd: number;
  remaining_usd: number;
  exceeded: boolean;
};
type Approval = ApprovalItem;
type Trace = TraceEntry;

type StepCost = { step: string; cost: number; latency: number; count: number };

const STEPS = ["RAG Retrieval", "LLM Generation", "Tool Execution"];

const fmtMoney = (v: number) => `$${Number(v || 0).toFixed(4)}`;
const fmtInt = (v: number) => Number(v || 0).toLocaleString();
const fmtPct = (v: number) => `${(Number(v || 0) * 100).toFixed(1)}%`;

function StepBar({ label, value, max, accent }: { label: string; value: number; max: number; accent: string }) {
  const width = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className="text-emerald-100/80 font-medium">{label}</span>
        <span className="font-mono tabular-nums text-white/70">{fmtMoney(value)}</span>
      </div>
      <div className="h-2 rounded-full bg-black/30 border border-white/10 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-700 ${accent}`}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const s = (status || "").toLowerCase();
  const cls = s.includes("ready")
    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
    : s.includes("processing")
    ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
    : s.includes("failed") || s.includes("blocked") || s.includes("denied")
    ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
    : "border-sky-400/40 bg-sky-500/15 text-sky-200";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-tight ${cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.includes("ready") ? "bg-emerald-300" : s.includes("processing") ? "bg-amber-300 animate-pulse" : s.includes("failed") || s.includes("blocked") ? "bg-rose-300" : "bg-sky-300"}`} />
      {status || "unknown"}
    </span>
  );
}

export default function AnalyticsDashboard() {
  const [budget, setBudget] = useState<Budget | null>(null);
  const [documents, setDocuments] = useState<DocumentIngestionStatus[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [traces, setTraces] = useState<Trace[]>([]);
  const [slackLive, setSlackLive] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [b, docs, apps, tr, integ] = await Promise.all([
        getTenantBudget(),
        getDocumentStatuses(),
        getApprovals(),
        getTraces(50),
        getIntegrationStatus(),
      ]);
      setBudget(b);
      setDocuments(docs);
      setApprovals(apps.approvals ?? []);
      setTraces(tr.traces ?? []);
      setSlackLive(!!integ.slack_configured);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load analytics data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const interval = setInterval(() => { void load(); }, 10000);
    return () => clearInterval(interval);
  }, [load]);

  const stepCosts: StepCost[] = useMemo(() => {
    const buckets: Record<string, StepCost> = {
      "RAG Retrieval": { step: "RAG Retrieval", cost: 0, latency: 0, count: 0 },
      "LLM Generation": { step: "LLM Generation", cost: 0, latency: 0, count: 0 },
      "Tool Execution": { step: "Tool Execution", cost: 0, latency: 0, count: 0 },
    };
    for (const t of traces) {
      const name = (t.step_name || "").toLowerCase();
      let key = "LLM Generation";
      if (name.includes("rag") || name.includes("retrieval") || name.includes("search") || name.includes("ingest") || name.includes("embedding")) key = "RAG Retrieval";
      else if (name.includes("tool") || name.includes("refund") || name.includes("email") || name.includes("crm") || name.includes("lookup")) key = "Tool Execution";
      const b = buckets[key];
      b.cost += Number(t.estimated_cost_usd || 0);
      b.latency += Number(t.latency_ms || 0);
      b.count += 1;
    }
    return STEPS.map((s) => buckets[s]);
  }, [traces]);

  const totalSpend = useMemo(() => traces.reduce((s, t) => s + Number(t.estimated_cost_usd || 0), 0), [traces]);
  const totalTokens = useMemo(
    () => traces.reduce((s, t) => s + Number(t.prompt_tokens || 0) + Number(t.completion_tokens || 0), 0),
    [traces]
  );
  const totalLatency = useMemo(
    () => traces.reduce((s, t) => s + Number(t.latency_ms || 0), 0),
    [traces]
  );

  const piiRedactions = useMemo(() => {
    let count = 0;
    for (const t of traces) {
      const meta = (t.metadata ?? {}) as Record<string, unknown>;
      if (typeof meta["pii_redactions"] === "number") count += meta["pii_redactions"];
      else if ((t.step_name || "").toLowerCase().includes("pii")) count += 1;
    }
    return count;
  }, [traces]);

  const guardrailBlocks = useMemo(() => {
    let count = 0;
    for (const t of traces) {
      const meta = (t.metadata ?? {}) as Record<string, unknown>;
      if (typeof meta["guardrail_blocks"] === "number") count += meta["guardrail_blocks"];
      else if ((t.status || "").toLowerCase() === "blocked" || (t.step_name || "").toLowerCase().includes("guardrail")) count += 1;
    }
    return count;
  }, [traces]);

  const approvalRate = useMemo(() => {
    if (traces.length === 0) return 0;
    const hitl = traces.filter((t) => (t.step_name || "").toLowerCase().includes("approval") || (t.metadata ?? {})["hitl"] === true).length;
    return hitl / traces.length;
  }, [traces]);

  const docsHealth = useMemo(() => {
    const ready = documents.filter((d) => d.status === "ready").length;
    const processing = documents.filter((d) => d.status === "processing").length;
    const failed = documents.filter((d) => d.status === "failed").length;
    return { ready, processing, failed, total: documents.length };
  }, [documents]);

  const filteredTraces = useMemo(() => {
    const q = query.trim().toLowerCase();
    return traces.filter((t) => {
      if (statusFilter !== "all" && (t.status || "").toLowerCase() !== statusFilter) return false;
      if (!q) return true;
      return `${t.step_name} ${t.status} ${t.thread_id ?? ""}`.toLowerCase().includes(q);
    });
  }, [traces, query, statusFilter]);

  const maxStepCost = Math.max(1, ...stepCosts.map((s) => s.cost));

  const kpis = [
    {
      label: "Monthly AI Spend vs Cap",
      value: budget ? `${fmtMoney(budget.month_to_date_spend_usd)} / ${fmtMoney(budget.monthly_budget_usd)}` : fmtMoney(totalSpend),
      sub: budget ? `${budget.exceeded ? "Budget exceeded" : `${fmtMoney(budget.remaining_usd)} remaining`}` : "Live tenant budget",
      icon: TrendingUp,
      accent: budget?.exceeded ? "text-rose-300" : "text-emerald-300",
      bar: budget ? Math.min(100, (budget.month_to_date_spend_usd / Math.max(0.0001, budget.monthly_budget_usd)) * 100) : 0,
    },
    {
      label: "Total Tokens Processed",
      value: fmtInt(totalTokens),
      sub: `${fmtInt(traces.reduce((s, t) => s + Number(t.prompt_tokens || 0), 0))} prompt · ${fmtInt(traces.reduce((s, t) => s + Number(t.completion_tokens || 0), 0))} completion`,
      icon: Zap,
      accent: "text-yellow-300",
      bar: Math.min(100, (totalTokens / 100000) * 100),
    },
    {
      label: "PII Redactions & Guardrail Blocks",
      value: `${fmtInt(piiRedactions)} / ${fmtInt(guardrailBlocks)}`,
      sub: "PII redactions · guardrail blocks",
      icon: ShieldAlert,
      accent: "text-pink-300",
      bar: Math.min(100, (piiRedactions + guardrailBlocks) / 50 * 100),
    },
    {
      label: "HITL Approval Rate",
      value: fmtPct(approvalRate),
      sub: `${approvals.length} pending · ${slackLive ? "Slack live" : "Slack simulated"}`,
      icon: CheckCircle2,
      accent: "text-sky-300",
      bar: approvalRate * 100,
    },
  ];

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl md:text-2xl font-semibold text-emerald-50 tracking-tight">Executive Analytics</h1>
          <p className="text-xs text-emerald-200/60">Tenant-scoped governance, spend, and audit intelligence</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${slackLive ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200" : "border-amber-400/35 bg-amber-500/10 text-amber-200"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${slackLive ? "bg-emerald-300" : "bg-amber-300 animate-pulse"}`} />
            {slackLive ? "Slack: Live Webhook" : "Slack: Simulated"}
          </span>
          <button
            onClick={() => { void exportCompliancePdf(); }}
            className="btn-sheen flex items-center gap-1.5 rounded-lg border border-pink-400/40 bg-gradient-to-r from-pink-600 to-fuchsia-600 px-3 py-2 text-xs font-semibold text-white shadow-lg shadow-pink-500/25 transition-all hover:from-pink-500 hover:to-fuchsia-500"
          >
            <Download className="w-3.5 h-3.5" />
            Download Compliance PDF
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
          <TriangleAlert className="w-3.5 h-3.5 shrink-0" />
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="rounded-xl border border-white/15 bg-[#0B0F17] p-4 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16),0_10px_24px_rgba(0,0,0,0.25)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-200/60 leading-tight">{k.label}</div>
                  <div className={`mt-2 font-mono text-lg font-semibold tabular-nums tracking-tight ${k.accent}`}>{k.value}</div>
                  <div className="mt-1 text-[11px] text-emerald-200/55">{k.sub}</div>
                </div>
                <span className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-400/20 flex items-center justify-center shrink-0">
                  <Icon className={`w-4 h-4 ${k.accent}`} />
                </span>
              </div>
              <div className="mt-3 h-1.5 rounded-full bg-black/30 border border-white/10 overflow-hidden">
                <div className={`h-full rounded-full ${k.accent === "text-rose-300" ? "bg-rose-400" : k.accent === "text-pink-300" ? "bg-pink-400" : k.accent === "text-yellow-300" ? "bg-yellow-400" : "bg-gradient-to-r from-emerald-400 to-teal-300"}`} style={{ width: `${k.bar}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        <section className="rounded-xl border border-white/15 bg-[#0B0F17] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-pink-300">
              <BarChart3 className="w-3.5 h-3.5" /> Cost per Workflow Step
            </h2>
            <span className="text-[11px] text-emerald-200/55 font-mono tabular-nums">total {fmtMoney(totalSpend)}</span>
          </div>
          <div className="space-y-3">
            {stepCosts.map((s) => (
              <StepBar
                key={s.step}
                label={s.step}
                value={s.cost}
                max={maxStepCost}
                accent={s.step === "RAG Retrieval" ? "bg-emerald-400" : s.step === "LLM Generation" ? "bg-pink-400" : "bg-yellow-400"}
              />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1">
            {stepCosts.map((s) => (
              <div key={s.step} className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-2 text-center">
                <div className="text-[10px] uppercase tracking-tight text-emerald-200/50 truncate">{s.step}</div>
                <div className="font-mono text-xs text-emerald-50/90 tabular-nums">{fmtInt(s.count)} runs</div>
                <div className="text-[10px] text-white/50 font-mono tabular-nums">{Math.round(s.latency / Math.max(1, s.count))}ms avg</div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-white/15 bg-[#0B0F17] p-4 space-y-3">
          <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
            <Database className="w-3.5 h-3.5" /> Document Ingestion Health
          </h2>
          <div className="flex items-center gap-2 h-3 overflow-hidden rounded-full border border-white/10 bg-black/30">
            <div className="bg-emerald-400 h-full transition-all" style={{ width: `${docsHealth.total ? (docsHealth.ready / docsHealth.total) * 100 : 0}%` }} />
            <div className="bg-amber-400 h-full transition-all" style={{ width: `${docsHealth.total ? (docsHealth.processing / docsHealth.total) * 100 : 0}%` }} />
            <div className="bg-rose-400 h-full transition-all" style={{ width: `${docsHealth.total ? (docsHealth.failed / docsHealth.total) * 100 : 0}%` }} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-2 py-2 text-center">
              <div className="text-[10px] uppercase text-emerald-200/60">Ready</div>
              <div className="font-mono text-sm text-emerald-200 tabular-nums">{docsHealth.ready}</div>
            </div>
            <div className="rounded-lg border border-amber-400/20 bg-amber-500/10 px-2 py-2 text-center">
              <div className="text-[10px] uppercase text-amber-200/60">Processing</div>
              <div className="font-mono text-sm text-amber-200 tabular-nums">{docsHealth.processing}</div>
            </div>
            <div className="rounded-lg border border-rose-400/20 bg-rose-500/10 px-2 py-2 text-center">
              <div className="text-[10px] uppercase text-rose-200/60">Failed</div>
              <div className="font-mono text-sm text-rose-200 tabular-nums">{docsHealth.failed}</div>
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] text-emerald-200/60">
            <span>{docsHealth.total} document{docsHealth.total === 1 ? "" : "s"} indexed</span>
            <span className="font-mono tabular-nums">{totalLatency > 0 ? `${Math.round(totalLatency)}ms total` : "no traces"}</span>
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-white/15 bg-[#0B0F17] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-yellow-300">
            <FileText className="w-3.5 h-3.5" /> Recent Governance &amp; Audit
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2 py-1.5">
              <Search className="w-3.5 h-3.5 text-emerald-200/60" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter step, status, thread…"
                className="w-40 bg-transparent text-xs text-emerald-50 outline-none placeholder:text-emerald-200/40"
                aria-label="Filter audit entries"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-white/15 bg-white/[0.04] px-2 py-1.5 text-xs text-emerald-50 outline-none"
              aria-label="Filter by status"
            >
              <option value="all" className="bg-[#0B0F17] text-emerald-50/90">All statuses</option>
              <option value="success" className="bg-[#0B0F17] text-emerald-50/90">success</option>
              <option value="blocked" className="bg-[#0B0F17] text-emerald-50/90">blocked</option>
              <option value="processing" className="bg-[#0B0F17] text-emerald-50/90">processing</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[10px] uppercase tracking-[0.1em] text-emerald-200/60">
                <th className="px-2 py-2 font-semibold">Timestamp</th>
                <th className="px-2 py-2 font-semibold">Action / Step</th>
                <th className="px-2 py-2 font-semibold">Latency</th>
                <th className="px-2 py-2 font-semibold">Cost</th>
                <th className="px-2 py-2 font-semibold">Status</th>
                <th className="px-2 py-2 font-semibold">Thread</th>
              </tr>
            </thead>
            <tbody>
              {filteredTraces.slice(0, 25).map((t) => (
                <tr key={t.id} className="border-b border-white/5 hover:bg-white/[0.03] transition-colors">
                  <td className="px-2 py-2 font-mono text-[11px] text-emerald-200/60 whitespace-nowrap">
                    {t.created_at ? new Date(t.created_at).toLocaleString() : "—"}
                  </td>
                  <td className="px-2 py-2 text-emerald-50/90">{t.step_name || "—"}</td>
                  <td className="px-2 py-2 font-mono tabular-nums text-white/70">{Math.round(t.latency_ms || 0)}ms</td>
                  <td className="px-2 py-2 font-mono tabular-nums text-white/70">{fmtMoney(t.estimated_cost_usd)}</td>
                  <td className="px-2 py-2"><StatusPill status={t.status} /></td>
                  <td className="px-2 py-2 font-mono text-[11px] text-emerald-200/50">{t.thread_id ? t.thread_id.slice(0, 10) : "—"}</td>
                </tr>
              ))}
              {filteredTraces.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-2 py-8 text-center text-emerald-200/50">
                    No audit entries match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between text-[11px] text-emerald-200/50">
          <span>Showing {Math.min(25, filteredTraces.length)} of {traces.length} traces</span>
          <span className="flex items-center gap-1.5"><Lock className="w-3 h-3" /> Tenant-isolated</span>
        </div>
      </section>

      {loading && <div className="flex items-center justify-center gap-2 text-xs text-emerald-200/50"><Sparkles className="w-3.5 h-3.5 animate-pulse" /> Refreshing analytics…</div>}
    </div>
  );
}