"use client";

import { Database, FileText, Plus, Search, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { loadDemoPolicy, getCrmOverview, resetCrm, uploadPdf, CrmOverview } from "@/lib/api";

type StatusVariant = "active" | "completed" | "refunded" | "pending" | "processing" | "delivered" | "churn_risk" | "suspended" | "shipped" | "cancelled";

function StatusBadge({ status }: { status: string }) {
  const variant: StatusVariant = status as StatusVariant;
  const getColor = (): string => {
    switch (variant) {
      case "active": return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
      case "completed": return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
      case "refunded": return "bg-rose-500/10 text-rose-400 border-rose-500/20";
      case "pending": return "bg-amber-500/10 text-amber-400 border-amber-500/20";
      case "processing": return "bg-blue-500/10 text-blue-400 border-blue-500/20";
      case "shipped": return "bg-blue-500/10 text-blue-400 border-blue-500/20";
      case "delivered": return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
      case "cancelled": return "bg-slate-600/10 text-slate-400 border-slate-600/20";
      case "churn_risk": return "bg-amber-500/10 text-amber-400 border-amber-500/20";
      case "suspended": return "bg-rose-500/10 text-rose-400 border-rose-500/20";
      default: return "bg-slate-800 text-slate-400 border-slate-700/30";
    }
  };

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium uppercase tracking-tighter border ${getColor()}`}>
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
  const [ingesting, setIngesting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ filename: string; pages: number; chunks: number; status: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [refreshingCrm, setRefreshingCrm] = useState(false);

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

  const scenarios = [
    {
      id: "policy-lookup",
      title: "Policy Lookup (RAG + Citations)",
      description: "Ask about SLA credit tiers, refund windows, HITL rules.",
      message: "What are the SLA uptime credit tiers and refund rules for Enterprise customers? Cite the policy.",
      icon: <FileText className="w-5 h-5 text-cyan-400" />,
      color: "border-cyan-500/20 text-cyan-400",
    },
    {
      id: "crm-check",
      title: "Low-Risk CRM Check",
      description: "Read-only customer & order lookup.",
      message: "Look up customer Acme Logistics GmbH (lena.fischer@acmelogistics.example) and list their orders, including Order #2001 (Enterprise Annual Renewal (FY2026), $25000.00).",
      icon: <Search className="w-5 h-5 text-blue-400" />,
      color: "border-blue-500/20 text-blue-400",
    },
    {
      id: "high-risk-refund",
      title: "High-Risk Refund (HITL Gate)",
      description: "Triggers human-in-the-loop approval before execution.",
      message: "For Acme Logistics GmbH (lena.fischer@acmelogistics.example, customer_id 1001), process a $750.00 USD refund for Order #2002 (Premium Support Package (Q1 Add-on), $7500.00, refund_eligible=true) due to SLA downtime. Before taking action, check the company policy and confirm approval is required. Then issue the refund for order_id 2002 and send a confirmation email to lena.fischer@acmelogistics.example.",
      icon: <Plus className="w-5 h-5 text-rose-400" />,
      color: "border-rose-500/20 text-rose-400",
    },
  ];

  return (
    <aside className="flex flex-col h-full border-r border-slate-800 bg-slate-950/50 backdrop-blur-sm overflow-hidden">
      {/* Knowledge Base */}
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <FileText className="w-3 h-3" />
            Knowledge Base
          </h2>

          <div className="space-y-2">
            <button
              onClick={handleLoadDemo}
              disabled={loading}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-sm text-slate-200 transition-colors disabled:opacity-50"
            >
              <span className="flex items-center gap-2">
                <Upload className="w-4 h-4" />
                1-Click Load Policy PDF
              </span>
              {loading ? (
                <span className="text-xs text-slate-500 animate-pulse">loading&hellip;</span>
              ) : (
                <span className="text-xs text-slate-400">Enterprise_Refund_and_SLA_Policy.pdf</span>
              )}
            </button>

            <div className="relative group">
              <label className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-slate-700 bg-slate-900/50 hover:bg-slate-800 text-sm text-slate-300 cursor-pointer transition-colors">
                <span className="flex items-center gap-2">
                  <Upload className="w-4 h-4" />
                  Drag & Drop PDF
                </span>
                <input
                  type="file"
                  accept=".pdf"
                  className="sr-only"
                  onChange={handleFileUpload}
                />
              </label>
            </div>

            {uploadProgress && (
              <div className="px-3 py-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 text-emerald-300 text-xs">
                <div className="flex items-center gap-2">
                  <FileText className="w-3 h-3 mr-1" />
                  <span className="font-medium">{uploadProgress.filename}</span>
                </div>
                <div className="text-slate-400 mt-0.5">
                  {uploadProgress.pages} page(s) &bull; {uploadProgress.chunks} chunk(s)&mdash;{uploadProgress.status}
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-800">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">1-Click Demo Scenarios</h3>
            <div className="space-y-2">
              {scenarios.map((s) => (
                <button
                  key={s.id}
                  onClick={() => onSendMessage(s.message)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-sm text-slate-200 transition-colors text-left"
                >
                  <span className={`w-8 h-8 rounded flex items-center justify-center shrink-0 ${s.color}`}>
                    {s.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate">{s.title}</div>
                    <div className="text-[10px] text-slate-500 truncate mt-0.5">{s.description}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Live CRM Viewer */}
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
                <Database className="w-3 h-3" />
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

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="text-slate-500 uppercase tracking-tighter border-b border-slate-800">
                  <th className="pb-2 font-medium w-1/3">Customer</th>
                  <th className="pb-2 font-medium w-1/6">Tier</th>
                  <th className="pb-2 font-medium w-1/6">Orders</th>
                  <th className="pb-2 font-medium w-1/4">Status</th>
                </tr>
              </thead>
              <tbody>
                {crm ? crm.customers
                  .filter((c) => {
                    if (statusFilter === "all") return true;
                    if (c.account_status === statusFilter) return true;
                    return crm.orders.some((o) => o.customer_id === c.id && o.status === statusFilter);
                  })
                  .map((c) => {
                  const customerOrders = crm.orders.filter((o) => o.customer_id === c.id);
                  const latestStatus = customerOrders.length > 0 ? customerOrders[0].status : "&mdash;";
                  return (
                    <tr key={c.id} className="border-b border-slate-800/50 hover:bg-slate-900/30 transition-colors">
                      <td className="py-2 text-slate-300 font-medium">{c.name}</td>
                      <td className="py-2"><StatusBadge status={c.tier} /></td>
                      <td className="py-2 text-slate-400">{customerOrders.length}</td>
                      <td className="py-2"><StatusBadge status={latestStatus} /></td>
                    </tr>
                  );
                }) : (
                  <tr><td colSpan={4} className="py-4 text-center text-slate-500 text-xs">Loading CRM data&hellip;</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {crm && (
            <div className="mt-3 p-2 rounded-lg border border-slate-800 bg-slate-900/30 text-xs text-slate-400">
              <div className="flex justify-between">
                <span>{crm.customers.length} customers</span>
                <span>{crm.orders.length} orders</span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Sticky bottom note */}
      <div className="p-4 border-t border-slate-800 bg-slate-950/80 text-[10px] text-slate-500 leading-relaxed">
        Demo environment seeded with 5 enterprise B2B customers and 8 orders. Use the high-risk refund scenario to test the Human-in-the-Loop safety gate.
      </div>
    </aside>
  );
}
