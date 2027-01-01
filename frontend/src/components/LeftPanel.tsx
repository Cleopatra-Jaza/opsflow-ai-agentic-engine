"use client";

import { CheckCircle2, ChevronDown, ChevronRight, Database, FileText, Play, RefreshCw, Search, ShieldAlert, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { loadDemoPolicy, getCrmOverview, resetCrm, uploadPdf, getDocumentStatuses, deleteDocument, CrmOverview, DocumentIngestionStatus, TENANT_EVENT } from "@/lib/api";

type StatusVariant = "active" | "completed" | "refunded" | "pending" | "processing" | "delivered" | "churn_risk" | "suspended" | "shipped" | "cancelled";

function StatusBadge({ status }: { status: string }) {
  const variant: StatusVariant = status as StatusVariant;
  const getColor = (): string => {
    switch (variant) {
      case "active": return "bg-emerald-500/15 text-emerald-200 border-emerald-400/35 shadow-[0_0_10px_rgba(16,185,129,0.10)]";
      case "completed": return "bg-emerald-500/15 text-emerald-200 border-emerald-400/30";
      case "refunded": return "bg-rose-500/10 text-rose-300 border-rose-500/30";
      case "pending": return "bg-yellow-400/15 text-yellow-200 border-yellow-400/35";
      case "processing": return "bg-pink-500/10 text-pink-200 border-pink-400/30";
      case "shipped": return "bg-pink-500/10 text-pink-200 border-pink-400/30";
      case "delivered": return "bg-emerald-500/15 text-emerald-200 border-emerald-400/30";
      case "cancelled": return "bg-emerald-900/30 text-emerald-100/75 border-emerald-500/20";
      case "churn_risk": return "bg-yellow-400/15 text-yellow-200 border-yellow-400/35";
      case "suspended": return "bg-rose-500/10 text-rose-300 border-rose-500/30";
      default: return "bg-emerald-950/60 text-emerald-100/75 border-emerald-500/20";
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
        <div key={i} className="rounded-lg border border-emerald-500/15 bg-[#0b221a]/65 px-3 py-3">
          <div className="flex items-center gap-3">
            <div className="w-3.5 h-3.5 rounded bg-emerald-950/60" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-36 rounded bg-emerald-950/60" />
              <div className="h-2.5 w-24 rounded bg-emerald-950/50" />
            </div>
            <div className="h-5 w-16 rounded bg-emerald-950/60" />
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

  const handleDeleteDocument = async (id: number, filename: string) => {
    if (!window.confirm(`Delete "${filename}" and its indexed chunks?`)) return;
    try {
      await deleteDocument(id);
      await fetchDocs();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed to delete document");
    }
  };

  useEffect(() => {
    void fetchCrm(false);
    void fetchDocs();

    const interval = setInterval(() => { void fetchCrm(false); void fetchDocs(); }, 8000);
    const onTenant = () => { void fetchCrm(false); void fetchDocs(); };
    const onCommand = (e: Event) => {
      const detail = (e as CustomEvent<{ action?: string }>).detail;
      if (detail?.action === "load-policy") void handleLoadDemo();
      if (detail?.action === "run-refund") {
        const refund = scenarios.find((s) => s.id === "high-risk-refund");
        if (refund) onSendMessage(refund.message);
      }
    };
    window.addEventListener(TENANT_EVENT, onTenant as EventListener);
    window.addEventListener("opsflow:command", onCommand as EventListener);
    return () => {
      clearInterval(interval);
      window.removeEventListener(TENANT_EVENT, onTenant as EventListener);
      window.removeEventListener("opsflow:command", onCommand as EventListener);
    };
  }, [fetchCrm, fetchDocs]);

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
      icon: <FileText className="w-4 h-4 text-emerald-300" />,
    },
    {
      id: "crm-check",
      title: "Low-Risk CRM Check",
      description: "Read-only customer and order lookup.",
      message: "Look up customer Acme Logistics GmbH (lena.fischer@acmelogistics.example) and list their orders, including Order #2001 (Enterprise Annual Renewal (FY2026), $25000.00).",
      icon: <Search className="w-4 h-4 text-yellow-300" />,
    },
    {
      id: "high-risk-refund",
      title: "High-Risk Refund (HITL Gate)",
      description: "Triggers approval before execution.",
      message: "For Acme Logistics GmbH (lena.fischer@acmelogistics.example, customer_id 1001), process a $750.00 USD refund for Order #2002 (Premium Support Package (Q1 Add-on), $7500.00, refund_eligible=true) due to SLA downtime. Before taking action, check the company policy and confirm approval is required. Then issue the refund for order_id 2002 and send a confirmation email to lena.fischer@acmelogistics.example.",
      icon: <ShieldAlert className="w-4 h-4 text-pink-300" />,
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

  useEffect(() => {
    if (!documents.some((d) => d.status === "processing")) return;
    const interval = setInterval(() => { void fetchDocs(); }, 3000);
    return () => clearInterval(interval);
  }, [documents, fetchDocs]);

  const isProcessing = documents.some((d) => d.status === "processing");

  return (
    <aside className="flex flex-col h-full border-r border-emerald-500/15 bg-[#06140f]/70 backdrop-blur-sm overflow-hidden">
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        <section className="space-y-3">
          <div className="rounded-xl border border-emerald-500/20 bg-[#0b221a]/90 p-4 shadow-md">
            <div className="flex items-center justify-between mb-2.5 gap-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-pink-400"><span className="inline-block mr-2 align-middle h-3 w-1 rounded-full bg-pink-500"></span><span className="tracking-tight">2-Step Demo Guide</span></h2>
              <span className="text-xs text-emerald-200/60">~60 sec</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className={`rounded-xl border px-3 py-2.5 backdrop-blur-xl transition-all duration-300 ${!policyLoaded ? "border-emerald-400/45 bg-emerald-500/15 ring-1 ring-emerald-400/25 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2),0_0_18px_rgba(16,185,129,0.12)]" : "border-emerald-400/25 bg-emerald-500/10 shadow-[inset_0_1px_1px_rgba(255,255,255,0.14)]"}`}>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                  {policyLoaded ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />}
                  <span className="text-emerald-300">STEP 1</span>
                </div>
                <div className="text-xs text-emerald-50 font-medium mt-1.5">{policyLoaded ? "Policy Ready" : "Load Policy PDF"}</div>
              </div>
              <div className={`rounded-xl border px-3 py-2.5 backdrop-blur-xl transition-all duration-300 ${policyLoaded ? "border-yellow-400/45 bg-yellow-400/15 ring-1 ring-yellow-400/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2),0_0_18px_rgba(250,204,21,0.10)]" : "border-yellow-400/20 bg-yellow-400/[0.06] shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)]"}`}>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                  <span className={`w-1.5 h-1.5 rounded-full ${policyLoaded ? "bg-yellow-300 animate-pulse shadow-[0_0_10px_rgba(250,204,21,0.8)]" : "bg-yellow-500/40"}`} />
                  <span className={policyLoaded ? "text-yellow-200" : "text-yellow-200/60"}>STEP 2</span>
                </div>
                <div className={`text-xs mt-1.5 font-medium ${policyLoaded ? "text-yellow-50" : "text-yellow-100/50"}`}>Run Agent Scenario</div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <button
              onClick={handleLoadDemo}
              disabled={loading}
              className={`w-full flex items-center justify-between px-3.5 py-3 rounded-lg border text-sm transition-all disabled:opacity-50 shadow-sm ${!policyLoaded ? "border-pink-500/50 bg-gradient-to-r from-pink-600 to-fuchsia-600 hover:from-pink-500 hover:to-fuchsia-500 text-white ring-1 ring-pink-400/30 shadow-lg shadow-pink-500/25" : "border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 text-emerald-50/90"}`}
            >
              <span className="flex items-center gap-2.5">
                {policyLoaded ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Upload className="w-4 h-4 text-pink-100" />}
                <span className="font-medium">{policyLoaded ? "Policy Loaded" : "1-Click Load Policy PDF"}</span>
              </span>
              {loading ? (
                <span className="text-xs text-emerald-100/75 animate-pulse">Loading...</span>
              ) : (
                <span className={`text-xs font-medium ${policyLoaded ? "text-emerald-300" : "text-pink-100/90"}`}>{policyLoaded ? "Ready" : "Start here"}</span>
              )}
            </button>

            <label className="flex items-center justify-between px-3.5 py-3 rounded-lg border border-emerald-500/20 bg-[#0b221a]/75 hover:bg-emerald-950/50 text-sm text-emerald-50/90 cursor-pointer transition-colors shadow-sm">
              <span className="flex items-center gap-2.5">
                <Upload className="w-4 h-4 text-emerald-200/60" />
                <span>Drag &amp; Drop PDF</span>
              </span>
              <span className="text-xs text-emerald-200/60">.pdf</span>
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
                  <div className="text-emerald-100/75 mt-1 flex items-center justify-between gap-2">
                    <span>{uploadProgress.pages} page(s) &bull; {uploadProgress.chunks} chunk(s) &mdash; {uploadProgress.status}</span>
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${uploadProgress.status === "processing" ? "border-amber-400/30 bg-amber-500/10 text-amber-200" : uploadProgress.status.startsWith("error") || uploadProgress.status === "offline" ? "border-rose-400/30 bg-rose-500/10 text-rose-200" : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${uploadProgress.status === "processing" ? "bg-amber-300 animate-pulse" : uploadProgress.status.startsWith("error") || uploadProgress.status === "offline" ? "bg-rose-300" : "bg-emerald-300"}`} />
                      {uploadProgress.status.startsWith("error") ? "failed" : uploadProgress.status}
                    </span>
                  </div>
                </button>
                {policyLoaded && showPolicyPreview && (
                  <div className="px-3 pb-3 pt-1 border-t border-emerald-500/15 space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-emerald-100/75">Indexed policy sections</div>
                    {POLICY_SECTIONS.map((s) => (
                      <div key={s.title} className="flex items-start gap-2 text-xs">
                        <span className="mt-1.5 w-1 h-1 rounded-full bg-emerald-400 shrink-0" />
                        <div>
                          <span className="text-emerald-50 font-medium">{s.title}:</span>{" "}
                          <span className="text-emerald-100/75">{s.detail}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-emerald-500/15">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-pink-400"><span className="inline-block mr-2 align-middle h-3 w-1 rounded-full bg-pink-500"></span><span className="tracking-tight">Active Policy Docs</span></h3>
              <div className="flex items-center gap-2">
                {isProcessing && <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-300"><span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />syncing</span>}
                <button
                  type="button"
                  onClick={() => { void fetchDocs(); }}
                  className="flex items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.05] px-2 py-1 text-[10px] font-medium text-emerald-100/80 hover:bg-white/[0.1] transition-colors"
                  title="Refresh document list"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh
                </button>
              </div>
            </div>
            {documents.length === 0 ? (
              <div className="rounded-lg border border-dashed border-emerald-500/20 bg-[#0b221a]/40 px-3 py-4 text-center text-xs text-emerald-200/50">
                No policy documents indexed yet. Load the demo policy or upload a PDF.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {documents.map((doc) => {
                  const status = doc.status;
                  const pill = status === "processing"
                    ? "border-amber-400/30 bg-amber-500/10 text-amber-200"
                    : status === "failed"
                    ? "border-rose-400/30 bg-rose-500/10 text-rose-200"
                    : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200";
                  const dot = status === "processing" ? "bg-amber-300 animate-pulse" : status === "failed" ? "bg-rose-300" : "bg-emerald-300";
                  const label = status === "processing" ? "Processing..." : status === "failed" ? "Failed" : "Ready";
                  return (
                    <li key={doc.id} className="group flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 backdrop-blur-xl transition-colors hover:bg-white/[0.07]">
                      <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-200/70" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-emerald-50/90 truncate">{doc.filename}</span>
                          <span className={`inline-flex items-center gap-1 shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-tight ${pill}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                            {label}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-emerald-200/60">
                          {doc.chunk_count ?? doc.total_chunks} chunks{doc.total_pages ? ` · ${doc.total_pages} pages` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => { void handleDeleteDocument(doc.id, doc.filename); }}
                        aria-label={`Delete ${doc.filename}`}
                        title="Delete document and indexed chunks"
                        className="shrink-0 rounded-md border border-rose-400/20 bg-rose-500/10 p-1 text-rose-200 opacity-0 transition-all group-hover:opacity-100 hover:bg-rose-500/25"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="pt-4 border-t border-emerald-500/15">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-pink-400"><span className="inline-block mr-2 align-middle h-3 w-1 rounded-full bg-pink-500"></span><span className="tracking-tight">1-Click Demo Scenarios</span></h3>
              {policyLoaded && <span className="text-xs font-medium text-yellow-300">Step 2 ready</span>}
            </div>
            <div className="space-y-2">
              {scenarios.map((s, idx) => {
                    const isGreen = s.id === "policy-lookup";
                    const isYellow = s.id === "crm-check";
                    const isPink = s.id === "high-risk-refund";
                    return (
                    <button
                      key={s.id}
                      onClick={() => onSendMessage(s.message)}
                      style={{ animationDelay: `${idx * 70}ms` }}
                      className={`group tilt-3d animate-fade-slide-up w-full flex items-center gap-3 px-3.5 py-3 rounded-xl border text-sm transition-all duration-300 text-left backdrop-blur-xl backdrop-saturate-150 ${
                        isPink
                          ? "bg-pink-500/[0.10] border-pink-400/40 hover:bg-pink-500/[0.16] hover:border-pink-300/60 text-pink-50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_10px_24px_rgba(236,72,153,0.12)]"
                          : isYellow
                          ? "bg-yellow-400/[0.09] border-yellow-400/35 hover:bg-yellow-400/[0.14] hover:border-yellow-300/55 text-yellow-50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_10px_24px_rgba(250,204,21,0.10)]"
                          : "bg-emerald-500/[0.09] border-emerald-400/35 hover:bg-emerald-500/[0.14] hover:border-emerald-300/55 text-emerald-50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_10px_24px_rgba(16,185,129,0.10)]"
                      }`}
                    >
                      <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)] ${isPink ? "bg-pink-500/18 border-pink-400/35" : isYellow ? "bg-yellow-400/15 border-yellow-400/35" : "bg-emerald-500/18 border-emerald-400/35"}`}>
                        {s.icon}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className={`font-medium truncate ${isPink ? "text-pink-50" : isYellow ? "text-yellow-50" : "text-emerald-50"}`}>{s.title}</div>
                        <div className="text-xs text-white/65 truncate mt-1">{s.description}</div>
                      </div>
                      <Play className={`w-3.5 h-3.5 shrink-0 ${isPink ? "text-pink-300/70 group-hover:text-pink-200" : isYellow ? "text-yellow-300/70 group-hover:text-yellow-200" : "text-emerald-300/70 group-hover:text-emerald-200"}`} />
                    </button>
                  );})}
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
              <Database className="w-3.5 h-3.5" />
              <span className="tracking-tight">Live CRM</span>
            </h2>
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-white/15 bg-white/[0.05] backdrop-blur-xl text-emerald-50/90 focus:outline-none focus:ring-1 focus:ring-yellow-400/40 shadow-[inset_0_1px_1px_rgba(255,255,255,0.14)]"
                aria-label="Filter CRM by status"
              >
                <option value="all" className="bg-[#0b221a] text-emerald-50/90">All statuses</option>
                <option value="active" className="bg-[#0b221a] text-emerald-50/90">active</option>
                <option value="churn_risk" className="bg-[#0b221a] text-emerald-50/90">churn_risk</option>
                <option value="suspended" className="bg-[#0b221a] text-emerald-50/90">suspended</option>
                <option value="completed" className="bg-[#0b221a] text-emerald-50/90">completed</option>
                <option value="pending" className="bg-[#0b221a] text-emerald-50/90">pending</option>
                <option value="processing" className="bg-[#0b221a] text-emerald-50/90">processing</option>
                <option value="shipped" className="bg-[#0b221a] text-emerald-50/90">shipped</option>
                <option value="delivered" className="bg-[#0b221a] text-emerald-50/90">delivered</option>
                <option value="cancelled" className="bg-[#0b221a] text-emerald-50/90">cancelled</option>
                <option value="refunded" className="bg-[#0b221a] text-emerald-50/90">refunded</option>
              </select>
              <button
                onClick={() => { void fetchCrm(true); }}
                disabled={refreshingCrm}
                className="btn-sheen flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-white/15 bg-white/[0.05] backdrop-blur-xl text-emerald-50/90 hover:bg-white/[0.09] disabled:opacity-50 transition-all duration-300 shadow-[inset_0_1px_1px_rgba(255,255,255,0.14)]"
                title="Refresh CRM data"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingCrm ? "animate-spin" : ""}`} />
                {refreshingCrm ? "Refreshing" : "Refresh"}
              </button>
              <button
                onClick={handleReset}
                disabled={loading}
                className="btn-sheen flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-rose-400/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/15 disabled:opacity-50 transition-all duration-300 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)]"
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
              {filteredCustomers.map((c, idx) => {
                const customerOrders = crm.orders.filter((o) => o.customer_id === c.id);
                const latestStatus = customerOrders.length > 0 ? customerOrders[0].status : "â€”";
                const expanded = expandedCustomers.has(c.id);
                return (
                  <div key={c.id} style={{ animationDelay: `${Math.min(idx * 50, 300)}ms` }} className="tilt-3d animate-fade-slide-up rounded-xl border border-white/15 bg-white/[0.05] backdrop-blur-xl backdrop-saturate-150 overflow-hidden shadow-[inset_0_1px_1px_rgba(255,255,255,0.16),0_8px_20px_rgba(0,0,0,0.16)]">
                    <button
                      onClick={() => toggleCustomer(c.id)}
                      className="w-full flex items-center gap-2.5 px-3 py-3 hover:bg-white/[0.05] transition-colors text-left"
                    >
                      {expanded ? <ChevronDown className="w-4 h-4 text-emerald-200/60 shrink-0" /> : <ChevronRight className="w-4 h-4 text-emerald-200/60 shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-emerald-50 truncate">{c.name}</span>
                          <StatusBadge status={c.tier} />
                        </div>
                        <div className="text-xs text-emerald-200/60 mt-1">{customerOrders.length} orders Â· latest: {latestStatus.replace("_", " ")}</div>
                      </div>
                      <StatusBadge status={c.account_status} />
                    </button>
                    {expanded && (
                      <div className="border-t border-white/10 bg-emerald-500/[0.05] px-3 py-2.5 space-y-2">
                        {customerOrders.length === 0 ? (
                          <div className="text-xs text-emerald-200/60 py-1">No orders.</div>
                        ) : customerOrders.map((o) => (
                          <div key={o.id} className="tilt-3d flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.04] backdrop-blur-xl px-3 py-2.5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.14)] transition-all duration-300">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-mono text-emerald-200/60">#{o.id}</span>
                                <span className="text-xs text-emerald-50/90 truncate">{o.product_name}</span>
                              </div>
                              <div className="mt-1.5 flex items-center gap-2 text-xs text-emerald-200/60">
                                <span className="font-mono tabular-nums text-emerald-50/90">${Number(o.amount_usd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                <span className={o.refund_eligible ? "text-emerald-300" : "text-emerald-200/60"}>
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
                <div className="py-8 text-center text-emerald-100/75 text-sm border border-dashed border-emerald-500/15 rounded-lg bg-[#0b221a]/50">No customers match this filter.</div>
              )}
            </div>
          )}

          {crm && (
            <div className="p-3 rounded-lg border border-emerald-500/20 bg-[#0b221a]/75 text-xs text-emerald-100/75 shadow-sm">
              <div className="flex justify-between">
                <span>{crm.customers.length} customers</span>
                <span>{crm.orders.length} orders</span>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="p-4 border-t border-white/10 bg-black/10 backdrop-blur-xl text-xs text-emerald-200/60 leading-relaxed">
        Demo CRM seeded with 5 enterprise B2B customers and 8 orders. Expand a customer row to watch order status changes (e.g. <span className="text-rose-300 font-medium">REFUNDED</span>) after approval.
      </div>
    </aside>
  );
}

















