"use client";

import { CheckCircle2, ChevronDown, ChevronRight, Database, FileText, Play, RefreshCw, Search, ShieldAlert, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { loadDemoPolicy, getCrmOverview, getTenantBudget, resetCrm, setTenantBudget, uploadPdf, getDocumentStatuses, CrmOverview, DocumentIngestionStatus, TenantBudgetStatus, TENANT_EVENT } from "@/lib/api";

type StatusVariant = "active" | "completed" | "refunded" | "pending" | "processing" | "delivered" | "churn_risk" | "suspended" | "shipped" | "cancelled";

function StatusBadge({ status }: { status: string }) {
  const variant: StatusVariant = status as StatusVariant;
  const getColor = (): string => {
    switch (variant) {
      case "active": return "bg-emerald-500/10 text-emerald-300 border-emerald-500/25";
      case "completed": return "bg-emerald-500/10 text-emerald-300 border-emerald-500/25";
      case "refunded": return "bg-rose-500/10 text-rose-300 border-rose-500/30";
      case "pending": return "bg-amber-500/10 text-amber-300 border-amber-500/25";
      case "processing": return "bg-indigo-500/10 text-indigo-300 border-indigo-500/25";
      case "shipped": return "bg-indigo-500/10 text-indigo-300 border-indigo-500/25";
      case "delivered": return "bg-emerald-500/10 text-emerald-300 border-emerald-500/25";
      case "cancelled": return "bg-slate-700/40 text-slate-300 border-slate-600/40";
      case "churn_risk": return "bg-amber-500/10 text-amber-300 border-amber-500/25";
      case "suspended": return "bg-rose-500/10 text-rose-300 border-rose-500/30";
      default: return "bg-slate-800 text-slate-300 border-slate-700";
    }
  };

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold uppercase tracking-tight border ${getColor()}`}>
      {status.replace("_", " ")}
    </span>
  );
}

function CrmSkeleton() {
  return (
    <div className="space-y-2 animate-pulse">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-3">
          <div className="flex items-center gap-3">
            <div className="w-3.5 h-3.5 rounded bg-slate-800" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-36 rounded bg-slate-800" />
              <div className="h-2.5 w-24 rounded bg-slate-800/80" />
            </div>
            <div className="h-5 w-16 rounded bg-slate-800" />
          </div>
        </div>
      ))}
    </div>
  );
}

const POLICY_SECTIONS = [
  { title: "Refund Tiers", detail: "Starter / Pro / Enterprise eligibility windows and prorated rules." },
  { title: "> $500 HITL Rule", detail: "Refunds above $500 require manager approval before execution." },
  { title: "SLA Credits", detail: "Uptime credit tiers and service-credit calculation thresholds." },
  { title: "Compliance", detail: "Evidence, audit logging, and customer communication requirements." },
];

interface LeftPanelProps {
  onSendMessage: (message: string) => void;
  onLoadDemo: () => void;
}

export default function LeftPanel({ onSendMessage, onLoadDemo }: LeftPanelProps) {
  const [crm, setCrm] = useState<CrmOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ filename: string; pages: number; chunks: number; status: string } | null>(null);
  const [documents, setDocuments] = useState<DocumentIngestionStatus[]>([]);
  const [budget, setBudget] = useState<TenantBudgetStatus | null>(null);
  const [budgetInput, setBudgetInput] = useState("10");
  const [savingBudget, setSavingBudget] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [refreshingCrm, setRefreshingCrm] = useState(false);
  const [expandedCustomers, setExpandedCustomers] = useState<Set<number>>(new Set());
  const [showPolicyPreview, setShowPolicyPreview] = useState(false);

  const policyLoaded = !!uploadProgress && !uploadProgress.status.startsWith("error") && uploadProgress.status !== "offline";

  const fetchCrm = useCallback(async (manual = false) => {
    if (manual) setRefreshingCrm(true);
    try {
      const data = await getCrmOverview();
      setCrm(data);
    } catch {
      // silent
    } finally {
      if (manual) setRefreshingCrm(false);
    }
  }, []);

  const fetchDocs = useCallback(async () => {
    try {
      const rows = await getDocumentStatuses();
      setDocuments(rows);
      const latest = rows[0];
      if (latest) {
        setUploadProgress({
          filename: latest.filename,
          pages: latest.total_pages,
          chunks: latest.total_chunks,
          status: latest.status === "failed" ? `error: ${latest.error_message || "ingestion failed"}` : latest.status,
        });
      }
    } catch {
      // silent
    }
  }, []);

  const fetchBudget = useCallback(async () => {
    try {
      const b = await getTenantBudget();
      setBudget(b);
      if (b) setBudgetInput(String(b.monthly_budget_usd));
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    void fetchCrm(false);
    void fetchDocs();
    void fetchBudget();
    const interval = setInterval(() => { void fetchCrm(false); void fetchDocs(); void fetchBudget(); }, 8000);
    const onTenant = () => { void fetchCrm(false); void fetchDocs(); void fetchBudget(); };
    window.addEventListener(TENANT_EVENT, onTenant as EventListener);
    return () => {
      clearInterval(interval);
      window.removeEventListener(TENANT_EVENT, onTenant as EventListener);
    };
  }, [fetchCrm, fetchDocs, fetchBudget]);

  const handleLoadDemo = async () => {
    setLoading(true);
    try {
      const res = await loadDemoPolicy();
      setUploadProgress({
        filename: res.filename,
        pages: res.total_pages,
        chunks: res.total_chunks,
        status: res.status,
      });
      if (res.status === "offline") {
        alert("Backend is offline. Start the API to load the demo policy.");
      } else if (res.status.startsWith("error")) {
        const detail = res.status.replace(/^error:\s*/i, "");
        alert(`Failed to load demo policy: ${detail.slice(0, 180)}${detail.length > 180 ? "..." : ""}`);
      } else {
        onLoadDemo();
        await fetchCrm(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    try {
      const res = await uploadPdf(file);
      setUploadProgress({
        filename: res.filename,
        pages: res.total_pages,
        chunks: res.total_chunks,
        status: res.status,
      });
      if (res.status === "offline" || res.status.startsWith("error")) {
        alert("Upload unavailable. Check that the backend is running.");
      } else {
        await fetchDocs();
      }
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  const handleReset = async () => {
    setLoading(true);
    try {
      const result = await resetCrm();
      if (result.status === "offline") {
        alert("Backend is offline. Start the API to reset CRM demo data.");
      } else {
        await fetchCrm(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const toggleCustomer = (id: number) => {
    setExpandedCustomers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const scenarios = [
    {
      id: "policy-lookup",
      title: "Policy Lookup (RAG + Citations)",
      description: "Ask about SLA credit tiers, refund windows, and HITL rules.",
      message: "What are the SLA uptime credit tiers and refund rules for Enterprise customers? Cite the policy.",
      icon: <FileText className="w-4 h-4 text-indigo-400" />,
    },
    {
      id: "crm-check",
      title: "Low-Risk CRM Check",
      description: "Read-only customer and order lookup.",
      message: "Look up customer Acme Logistics GmbH (lena.fischer@acmelogistics.example) and list their orders, including Order #2001 (Enterprise Annual Renewal (FY2026), $25000.00).",
      icon: <Search className="w-4 h-4 text-indigo-400" />,
    },
    {
      id: "high-risk-refund",
      title: "High-Risk Refund (HITL Gate)",
      description: "Triggers approval before execution.",
      message: "For Acme Logistics GmbH (lena.fischer@acmelogistics.example, customer_id 1001), process a $750.00 USD refund for Order #2002 (Premium Support Package (Q1 Add-on), $7500.00, refund_eligible=true) due to SLA downtime. Before taking action, check the company policy and confirm approval is required. Then issue the refund for order_id 2002 and send a confirmation email to lena.fischer@acmelogistics.example.",
      icon: <ShieldAlert className="w-4 h-4 text-rose-400" />,
    },
  ];

  const filteredCustomers = useMemo(() => {
    if (!crm) return [];
    return crm.customers.filter((c) => {
      if (statusFilter === "all") return true;
      if (c.account_status === statusFilter) return true;
      return crm.orders.some((o) => o.customer_id === c.id && o.status === statusFilter);
    });
  }, [crm, statusFilter]);

  return (
    <aside className="flex flex-col h-full border-r border-slate-800 bg-slate-950/60 backdrop-blur-sm overflow-hidden">
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        <section className="space-y-3">
          <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 shadow-md">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">2-Step Demo Guide</h2>
              <span className="text-xs text-slate-400">~60 sec</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className={`rounded-lg border px-3 py-2.5 ${!policyLoaded ? "border-indigo-500/40 bg-indigo-500/10 ring-1 ring-indigo-500/25" : "border-emerald-500/30 bg-emerald-500/5"}`}>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                  {policyLoaded ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />}
                  <span className={policyLoaded ? "text-emerald-300" : "text-indigo-300"}>Step 1</span>
                </div>
                <div className="text-xs text-slate-200 mt-1.5">{policyLoaded ? "Policy Ready" : "Load Policy PDF"}</div>
              </div>
              <div className={`rounded-lg border px-3 py-2.5 ${policyLoaded ? "border-indigo-500/40 bg-indigo-500/10 ring-1 ring-indigo-500/20" : "border-slate-800 bg-slate-950/50"}`}>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                  <span className={`w-1.5 h-1.5 rounded-full ${policyLoaded ? "bg-indigo-400 animate-pulse" : "bg-slate-600"}`} />
                  <span className={policyLoaded ? "text-indigo-300" : "text-slate-400"}>Step 2</span>
                </div>
                <div className={`text-xs mt-1.5 ${policyLoaded ? "text-slate-200" : "text-slate-400"}`}>Run Agent Scenario</div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <button
              onClick={handleLoadDemo}
              disabled={loading}
              className={`w-full flex items-center justify-between px-3.5 py-3 rounded-lg border text-sm transition-all disabled:opacity-50 shadow-sm ${!policyLoaded ? "border-indigo-500/45 bg-indigo-500/10 hover:bg-indigo-500/15 text-slate-100 ring-1 ring-indigo-500/30" : "border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 text-slate-200"}`}
            >
              <span className="flex items-center gap-2.5">
                {policyLoaded ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Upload className="w-4 h-4 text-indigo-400" />}
                <span className="font-medium">{policyLoaded ? "Policy Loaded" : "1-Click Load Policy PDF"}</span>
              </span>
              {loading ? (
                <span className="text-xs text-slate-300 animate-pulse">Loading...</span>
              ) : (
                <span className={`text-xs font-medium ${policyLoaded ? "text-emerald-300" : "text-indigo-300"}`}>{policyLoaded ? "Ready" : "Start here"}</span>
              )}
            </button>

            <label className="flex items-center justify-between px-3.5 py-3 rounded-lg border border-slate-700/80 bg-slate-900/70 hover:bg-slate-800/80 text-sm text-slate-200 cursor-pointer transition-colors shadow-sm">
              <span className="flex items-center gap-2.5">
                <Upload className="w-4 h-4 text-slate-400" />
                <span>Drag &amp; Drop PDF</span>
              </span>
              <span className="text-xs text-slate-400">.pdf</span>
              <input type="file" accept=".pdf" className="sr-only" onChange={handleFileUpload} />
            </label>

            {uploadProgress && (
              <div className={`rounded-lg border text-xs shadow-sm ${policyLoaded ? "border-emerald-500/25 bg-emerald-500/5 text-emerald-200" : "border-rose-500/25 bg-rose-500/5 text-rose-200"}`}>
                <button
                  type="button"
                  onClick={() => policyLoaded && setShowPolicyPreview((v) => !v)}
                  className={`w-full px-3 py-2.5 text-left ${policyLoaded ? "cursor-pointer hover:bg-emerald-500/5" : "cursor-default"}`}
                  aria-expanded={showPolicyPreview}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-medium truncate">{uploadProgress.filename}</span>
                    </div>
                    {policyLoaded && <span className="text-xs text-emerald-300/90">{showPolicyPreview ? "Hide sections" : "View sections"}</span>}
                  </div>
                  <div className="text-slate-300 mt-1 flex items-center justify-between gap-2">
                    <span>{uploadProgress.pages} page(s) &bull; {uploadProgress.chunks} chunk(s) &mdash; {uploadProgress.status}</span>
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${uploadProgress.status === "processing" ? "border-amber-400/30 bg-amber-500/10 text-amber-200" : uploadProgress.status.startsWith("error") || uploadProgress.status === "offline" ? "border-rose-400/30 bg-rose-500/10 text-rose-200" : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${uploadProgress.status === "processing" ? "bg-amber-300 animate-pulse" : uploadProgress.status.startsWith("error") || uploadProgress.status === "offline" ? "bg-rose-300" : "bg-emerald-300"}`} />
                      {uploadProgress.status.startsWith("error") ? "failed" : uploadProgress.status}
                    </span>
                  </div>
                </button>
                {policyLoaded && showPolicyPreview && (
                  <div className="px-3 pb-3 pt-1 border-t border-emerald-500/15 space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-300">Indexed policy sections</div>
                    {POLICY_SECTIONS.map((s) => (
                      <div key={s.title} className="flex items-start gap-2 text-xs">
                        <span className="mt-1.5 w-1 h-1 rounded-full bg-emerald-400 shrink-0" />
                        <div>
                          <span className="text-slate-100 font-medium">{s.title}:</span>{" "}
                          <span className="text-slate-300">{s.detail}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 shadow-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">FinOps Budget Guard</h3>
              <span className={`text-[11px] font-medium ${budget?.exceeded ? "text-rose-300" : "text-emerald-300"}`}>
                {budget?.exceeded ? "Budget exceeded" : "Within budget"}
              </span>
            </div>
            <div>
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Tenant AI Spend</span>
                <span className="font-mono">${Number(budget?.month_to_date_spend_usd ?? 0).toFixed(4)} / ${Number(budget?.monthly_budget_usd ?? 10).toFixed(2)}</span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${budget?.exceeded ? "bg-rose-400" : "bg-emerald-400"}`}
                  style={{ width: `${Math.min(100, ((budget?.month_to_date_spend_usd ?? 0) / Math.max(0.0001, budget?.monthly_budget_usd ?? 10)) * 100)}%` }}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                step="0.5"
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200 outline-none"
                aria-label="Monthly budget cap USD"
              />
              <button
                type="button"
                disabled={savingBudget}
                onClick={async () => {
                  const v = Number(budgetInput);
                  if (!Number.isFinite(v) || v < 0) return;
                  setSavingBudget(true);
                  try {
                    const updated = await setTenantBudget(v);
                    if (updated) setBudget(updated);
                  } finally {
                    setSavingBudget(false);
                  }
                }}
                className="shrink-0 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/20 disabled:opacity-50"
              >
                {savingBudget ? "Saving..." : "Set Cap"}
              </button>
            </div>
            <div className="text-[11px] text-slate-400">Circuit breaker blocks agent runs when monthly spend exceeds cap (HTTP 402).</div>
          </div>

          <div className="pt-4 border-t border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">1-Click Demo Scenarios</h3>
              {policyLoaded && <span className="text-xs font-medium text-emerald-300">Step 2 ready</span>}
            </div>
            <div className="space-y-2">
              {scenarios.map((s) => (
                <button
                  key={s.id}
                  onClick={() => onSendMessage(s.message)}
                  className={`group w-full flex items-center gap-3 px-3.5 py-3 rounded-lg border bg-slate-900/90 hover:bg-slate-800 text-sm text-slate-200 transition-all text-left shadow-sm ${policyLoaded ? "border-slate-700/80 hover:border-indigo-500/35" : "border-slate-800"}`}
                >
                  <span className="w-9 h-9 rounded-md flex items-center justify-center shrink-0 bg-slate-950 border border-slate-800">
                    {s.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate text-slate-100">{s.title}</div>
                    <div className="text-xs text-slate-300 truncate mt-1">{s.description}</div>
                  </div>
                  <Play className="w-3.5 h-3.5 text-slate-500 group-hover:text-indigo-300 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Database className="w-3.5 h-3.5" />
              Live CRM
            </h2>
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-700 bg-slate-900 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                aria-label="Filter CRM by status"
              >
                <option value="all" className="bg-slate-900 text-slate-200">All statuses</option>
                <option value="active" className="bg-slate-900 text-slate-200">active</option>
                <option value="churn_risk" className="bg-slate-900 text-slate-200">churn_risk</option>
                <option value="suspended" className="bg-slate-900 text-slate-200">suspended</option>
                <option value="completed" className="bg-slate-900 text-slate-200">completed</option>
                <option value="pending" className="bg-slate-900 text-slate-200">pending</option>
                <option value="processing" className="bg-slate-900 text-slate-200">processing</option>
                <option value="shipped" className="bg-slate-900 text-slate-200">shipped</option>
                <option value="delivered" className="bg-slate-900 text-slate-200">delivered</option>
                <option value="cancelled" className="bg-slate-900 text-slate-200">cancelled</option>
                <option value="refunded" className="bg-slate-900 text-slate-200">refunded</option>
              </select>
              <button
                onClick={() => { void fetchCrm(true); }}
                disabled={refreshingCrm}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors"
                title="Refresh CRM data"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingCrm ? "animate-spin" : ""}`} />
                {refreshingCrm ? "Refreshing" : "Refresh"}
              </button>
              <button
                onClick={handleReset}
                disabled={loading}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-rose-500/25 bg-rose-500/5 text-rose-300 hover:bg-rose-500/10 disabled:opacity-50 transition-colors"
                title="Reset demo CRM data"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          {!crm ? (
            <CrmSkeleton />
          ) : (
            <div className="space-y-2">
              {filteredCustomers.map((c) => {
                const customerOrders = crm.orders.filter((o) => o.customer_id === c.id);
                const latestStatus = customerOrders.length > 0 ? customerOrders[0].status : "â€”";
                const expanded = expandedCustomers.has(c.id);
                return (
                  <div key={c.id} className="rounded-lg border border-slate-700/80 bg-slate-900/90 overflow-hidden shadow-sm">
                    <button
                      onClick={() => toggleCustomer(c.id)}
                      className="w-full flex items-center gap-2.5 px-3 py-3 hover:bg-slate-800/60 transition-colors text-left"
                    >
                      {expanded ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-100 truncate">{c.name}</span>
                          <StatusBadge status={c.tier} />
                        </div>
                        <div className="text-xs text-slate-400 mt-1">{customerOrders.length} orders Â· latest: {latestStatus.replace("_", " ")}</div>
                      </div>
                      <StatusBadge status={c.account_status} />
                    </button>
                    {expanded && (
                      <div className="border-t border-slate-800 bg-slate-950/50 px-3 py-2.5 space-y-2">
                        {customerOrders.length === 0 ? (
                          <div className="text-xs text-slate-400 py-1">No orders.</div>
                        ) : customerOrders.map((o) => (
                          <div key={o.id} className="flex items-center justify-between gap-3 rounded-md border border-slate-800 bg-slate-900/70 px-3 py-2.5">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-mono text-slate-400">#{o.id}</span>
                                <span className="text-xs text-slate-200 truncate">{o.product_name}</span>
                              </div>
                              <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
                                <span className="font-mono text-slate-200">${Number(o.amount_usd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                <span className={o.refund_eligible ? "text-emerald-300" : "text-slate-400"}>
                                  {o.refund_eligible ? "refund eligible" : "not eligible"}
                                </span>
                              </div>
                            </div>
                            <StatusBadge status={o.status} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredCustomers.length === 0 && (
                <div className="py-8 text-center text-slate-300 text-sm border border-dashed border-slate-800 rounded-lg bg-slate-900/40">No customers match this filter.</div>
              )}
            </div>
          )}

          {crm && (
            <div className="p-3 rounded-lg border border-slate-700/80 bg-slate-900/70 text-xs text-slate-300 shadow-sm">
              <div className="flex justify-between">
                <span>{crm.customers.length} customers</span>
                <span>{crm.orders.length} orders</span>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="p-4 border-t border-slate-800 bg-slate-950/90 text-xs text-slate-400 leading-relaxed">
        Demo CRM seeded with 5 enterprise B2B customers and 8 orders. Expand a customer row to watch order status changes (e.g. <span className="text-rose-300 font-medium">REFUNDED</span>) after approval.
      </div>
    </aside>
  );
}









