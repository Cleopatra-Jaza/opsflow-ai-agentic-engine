"use client";

import { CheckCircle2, ChevronDown, ChevronRight, Database, FileText, Play, RefreshCw, Search, ShieldAlert, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { loadDemoPolicy, getCrmOverview, resetCrm, uploadPdf, CrmOverview } from "@/lib/api";

type StatusVariant = "active" | "completed" | "refunded" | "pending" | "processing" | "delivered" | "churn_risk" | "suspended" | "shipped" | "cancelled";

function StatusBadge({ status }: { status: string }) {
  const variant: StatusVariant = status as StatusVariant;
  const getColor = (): string => {
    switch (variant) {
      case "active": return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
      case "completed": return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
      case "refunded": return "bg-rose-500/10 text-rose-300 border-rose-500/30";
      case "pending": return "bg-amber-500/10 text-amber-400 border-amber-500/20";
      case "processing": return "bg-blue-500/10 text-blue-400 border-blue-500/20";
      case "shipped": return "bg-indigo-500/10 text-indigo-400 border-indigo-500/20";
      case "delivered": return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
      case "cancelled": return "bg-slate-600/10 text-slate-400 border-slate-600/20";
      case "churn_risk": return "bg-amber-500/10 text-amber-400 border-amber-500/20";
      case "suspended": return "bg-rose-500/10 text-rose-400 border-rose-500/20";
      default: return "bg-slate-800 text-slate-400 border-slate-700/30";
    }
  };

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-tight border ${getColor()}`}>
      {status}
    </span>
  );
}

interface LeftPanelProps {
  onSendMessage: (message: string) => void;
  onLoadDemo: () => void;
}

export default function LeftPanel({ onSendMessage, onLoadDemo }: LeftPanelProps) {
  const [crm, setCrm] = useState<CrmOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ filename: string; pages: number; chunks: number; status: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [refreshingCrm, setRefreshingCrm] = useState(false);
  const [expandedCustomers, setExpandedCustomers] = useState<Set<number>>(new Set());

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

  useEffect(() => {
    void fetchCrm(false);
    const interval = setInterval(() => { void fetchCrm(false); }, 8000);
    return () => clearInterval(interval);
  }, [fetchCrm]);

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
      if (res.status === "offline" || res.status.startsWith("error_")) {
        alert("Upload unavailable. Check that the backend is running.");
      } else {
        await fetchCrm(true);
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
      description: "Ask about SLA credit tiers, refund windows, HITL rules.",
      message: "What are the SLA uptime credit tiers and refund rules for Enterprise customers? Cite the policy.",
      icon: <FileText className="w-4 h-4 text-cyan-400" />,
      accent: "group-hover:border-cyan-500/30",
    },
    {
      id: "crm-check",
      title: "Low-Risk CRM Check",
      description: "Read-only customer & order lookup.",
      message: "Look up customer Acme Logistics GmbH (lena.fischer@acmelogistics.example) and list their orders, including Order #2001 (Enterprise Annual Renewal (FY2026), $25000.00).",
      icon: <Search className="w-4 h-4 text-blue-400" />,
      accent: "group-hover:border-blue-500/30",
    },
    {
      id: "high-risk-refund",
      title: "High-Risk Refund (HITL Gate)",
      description: "Triggers approval before execution.",
      message: "For Acme Logistics GmbH (lena.fischer@acmelogistics.example, customer_id 1001), process a $750.00 USD refund for Order #2002 (Premium Support Package (Q1 Add-on), $7500.00, refund_eligible=true) due to SLA downtime. Before taking action, check the company policy and confirm approval is required. Then issue the refund for order_id 2002 and send a confirmation email to lena.fischer@acmelogistics.example.",
      icon: <ShieldAlert className="w-4 h-4 text-rose-400" />,
      accent: "group-hover:border-rose-500/30",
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
    <aside className="flex flex-col h-full border-r border-slate-800 bg-slate-950/50 backdrop-blur-sm overflow-hidden">
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        <section className="space-y-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">2-Step Demo Guide</h2>
              <span className="text-[10px] text-slate-500">~60 sec</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className={`rounded-lg border px-2.5 py-2 ${!policyLoaded ? "border-cyan-500/40 bg-cyan-500/5 ring-1 ring-cyan-500/30" : "border-emerald-500/30 bg-emerald-500/5"}`}>
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide">
                  {policyLoaded ? <CheckCircle2 className="w-3 h-3 text-emerald-400" /> : <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />}
                  <span className={policyLoaded ? "text-emerald-300" : "text-cyan-300"}>Step 1</span>
                </div>
                <div className="text-[11px] text-slate-300 mt-1">{policyLoaded ? "Policy Ready" : "Load Policy PDF"}</div>
              </div>
              <div className={`rounded-lg border px-2.5 py-2 ${policyLoaded ? "border-indigo-500/40 bg-indigo-500/5 ring-1 ring-indigo-500/20" : "border-slate-800 bg-slate-950/40"}`}>
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide">
                  <span className={`w-1.5 h-1.5 rounded-full ${policyLoaded ? "bg-indigo-400 animate-pulse" : "bg-slate-600"}`} />
                  <span className={policyLoaded ? "text-indigo-300" : "text-slate-500"}>Step 2</span>
                </div>
                <div className={`text-[11px] mt-1 ${policyLoaded ? "text-slate-300" : "text-slate-500"}`}>Run Agent Scenario</div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <button
              onClick={handleLoadDemo}
              disabled={loading}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-sm transition-all disabled:opacity-50 ${!policyLoaded ? "border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/15 text-cyan-100 ring-1 ring-cyan-500/30 shadow-[0_0_0_1px_rgba(34,211,238,0.08)]" : "border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 text-slate-200"}`}
            >
              <span className="flex items-center gap-2">
                {policyLoaded ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Upload className="w-4 h-4 text-cyan-400" />}
                {policyLoaded ? "Policy Loaded" : "1-Click Load Policy PDF"}
              </span>
              {loading ? (
                <span className="text-xs text-slate-400 animate-pulse">loading&hellip;</span>
              ) : (
                <span className={`text-[10px] ${policyLoaded ? "text-emerald-400" : "text-cyan-300/80"}`}>{policyLoaded ? "Ready" : "Start here"}</span>
              )}
            </button>

            <label className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-slate-700 bg-slate-900/50 hover:bg-slate-800 text-sm text-slate-300 cursor-pointer transition-colors">
              <span className="flex items-center gap-2">
                <Upload className="w-4 h-4 text-slate-400" />
                Drag & Drop PDF
              </span>
              <span className="text-[10px] text-slate-500">.pdf</span>
              <input type="file" accept=".pdf" className="sr-only" onChange={handleFileUpload} />
            </label>

            {uploadProgress && (
              <div className={`px-3 py-2 rounded-lg border text-xs ${policyLoaded ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-300" : "border-rose-500/20 bg-rose-500/5 text-rose-300"}`}>
                <div className="flex items-center gap-2">
                  <FileText className="w-3 h-3" />
                  <span className="font-medium truncate">{uploadProgress.filename}</span>
                </div>
                <div className="text-slate-400 mt-0.5">
                  {uploadProgress.pages} page(s) &bull; {uploadProgress.chunks} chunk(s) &mdash; {uploadProgress.status}
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">1-Click Demo Scenarios</h3>
              {policyLoaded && <span className="text-[10px] text-emerald-400">Step 2 ready</span>}
            </div>
            <div className="space-y-2">
              {scenarios.map((s) => (
                <button
                  key={s.id}
                  onClick={() => onSendMessage(s.message)}
                  className={`group w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border bg-slate-900/80 hover:bg-slate-800 text-sm text-slate-200 transition-all text-left ${policyLoaded ? "border-slate-700 hover:border-indigo-500/30" : "border-slate-800"}`}
                >
                  <span className="w-8 h-8 rounded-md flex items-center justify-center shrink-0 bg-slate-950 border border-slate-800">
                    {s.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate text-slate-100">{s.title}</div>
                    <div className="text-[10px] text-slate-500 truncate mt-0.5">{s.description}</div>
                  </div>
                  <Play className="w-3 h-3 text-slate-600 group-hover:text-slate-300 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Database className="w-3 h-3" />
              Live CRM
            </h2>
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2 py-1 rounded text-[10px] font-medium border border-slate-700 bg-slate-900 text-slate-200 focus:outline-none focus:ring-1 focus:ring-cyan-500/50"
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
                className="flex items-center gap-1.5 px-2 py-1 rounded text-[10px] font-medium border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-50 transition-colors"
                title="Refresh CRM data"
              >
                <RefreshCw className={`w-3 h-3 ${refreshingCrm ? "animate-spin" : ""}`} />
                {refreshingCrm ? "Refreshing" : "Refresh"}
              </button>
              <button
                onClick={handleReset}
                disabled={loading}
                className="flex items-center gap-1.5 px-2 py-1 rounded text-[10px] font-medium border border-rose-500/20 bg-rose-500/5 text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 transition-colors"
                title="Reset demo CRM data"
              >
                <Trash2 className="w-3 h-3" />
                Reset
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {crm ? filteredCustomers.map((c) => {
              const customerOrders = crm.orders.filter((o) => o.customer_id === c.id);
              const latestStatus = customerOrders.length > 0 ? customerOrders[0].status : "—";
              const expanded = expandedCustomers.has(c.id);
              return (
                <div key={c.id} className="rounded-lg border border-slate-800 bg-slate-900/40 overflow-hidden">
                  <button
                    onClick={() => toggleCustomer(c.id)}
                    className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-slate-800/50 transition-colors text-left"
                  >
                    {expanded ? <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-slate-200 truncate">{c.name}</span>
                        <StatusBadge status={c.tier} />
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">{customerOrders.length} orders · latest: {latestStatus}</div>
                    </div>
                    <StatusBadge status={c.account_status} />
                  </button>
                  {expanded && (
                    <div className="border-t border-slate-800 bg-slate-950/40 px-3 py-2 space-y-1.5">
                      {customerOrders.length === 0 ? (
                        <div className="text-[10px] text-slate-500 py-1">No orders.</div>
                      ) : customerOrders.map((o) => (
                        <div key={o.id} className="flex items-center justify-between gap-2 rounded-md border border-slate-800/80 bg-slate-900/50 px-2.5 py-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-mono text-slate-500">#{o.id}</span>
                              <span className="text-[11px] text-slate-200 truncate">{o.product_name}</span>
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-500">
                              <span className="font-mono text-slate-300">${Number(o.amount_usd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                              <span className={o.refund_eligible ? "text-emerald-400" : "text-slate-500"}>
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
            }) : (
              <div className="py-6 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-lg">Loading CRM data&hellip;</div>
            )}
            {crm && filteredCustomers.length === 0 && (
              <div className="py-6 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-lg">No customers match this filter.</div>
            )}
          </div>

          {crm && (
            <div className="mt-1 p-2 rounded-lg border border-slate-800 bg-slate-900/30 text-xs text-slate-400">
              <div className="flex justify-between">
                <span>{crm.customers.length} customers</span>
                <span>{crm.orders.length} orders</span>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="p-4 border-t border-slate-800 bg-slate-950/80 text-[10px] text-slate-500 leading-relaxed">
        Demo CRM seeded with 5 enterprise B2B customers and 8 orders. Expand a customer row to watch order status changes (e.g. <span className="text-rose-300">REFUNDED</span>) after approval.
      </div>
    </aside>
  );
}
