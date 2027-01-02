"use client";

import { BellRing, Bot, CheckCircle2, ChevronDown, ChevronRight, ClipboardList, Clock3, DollarSign, Download, Lock, Radio, ShieldAlert, ShieldCheck, TriangleAlert, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { exportAuditPdf, getApprovals, getIntegrationStatus, getTraces, getUserRole, ROLE_EVENT, type ApprovalItem, type TraceEntry, type UserRole } from "@/lib/api";
import Card3D from "@/components/Card3D";

function RiskBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border border-rose-400/25 bg-rose-400/10 text-rose-300">
      <TriangleAlert className="w-3 h-3" />
      HIGH RISK (&gt; $500 Threshold)
    </span>
  );
}

function formatLatency(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0.00s";
  return `${(ms / 1000).toFixed(2)}s`;
}

function formatStepName(step: string): string {
  const s = (step || "").toLowerCase();
  if (s.includes("refund") && s.includes("pause")) return "HITL Pause";
  if (s.includes("approval") || s.includes("pause") || s.includes("hitl")) return "HITL Pause";
  if (s.includes("ingest") || s.includes("pdf") || s.includes("load_demo")) return "PDF Ingest";
  if (s.includes("search") || s.includes("rag")) return "RAG Search";
  if (s.includes("crm") || s.includes("lookup")) return "CRM Lookup";
  if (s.includes("email")) return "Email Action";
  if (s.includes("refund")) return "Refund Action";
  if (s.includes("agent") || s.includes("stream") || s.includes("run")) return "Agent Run";
  return step
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 28) || "Agent Run";
}

function stepBadgeClass(label: string): string {
  switch (label) {
    case "HITL Pause": return "bg-amber-400/10 text-amber-300 border-amber-400/25";
    case "PDF Ingest": return "bg-white/[0.06] text-white/70 border-white/[0.14]";
    case "RAG Search": return "bg-emerald-400/10 text-emerald-300 border-emerald-400/20";
    case "CRM Lookup": return "bg-white/[0.05] text-white/60 border-white/[0.12]";
    case "Refund Action": return "bg-rose-400/10 text-rose-300 border-rose-400/20";
    case "Email Action": return "bg-white/[0.05] text-white/60 border-white/[0.12]";
    default: return "bg-white/[0.04] text-white/55 border-white/[0.10]";
  }
}
function buildSparkPoints(values: number[], width: number, height: number, pad = 4): string {
  if (values.length === 0) return "";
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  return values
    .map((v, i) => {
      const x = (i / Math.max(values.length - 1, 1)) * (width - pad * 2) + pad;
      const y = height - pad - ((v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function AreaSpark({
  values,
  tone,
  id,
}: {
  values: number[];
  tone: "emerald" | "neutral";
  id: string;
}) {
  const w = 220;
  const h = 56;
  const points = buildSparkPoints(values, w, h, 5);
  const first = points.split(" ")[0] ?? "0,52";
  const last = points.split(" ").slice(-1)[0] ?? "220,52";
  const [fx] = first.split(",");
  const [lx] = last.split(",");
  const area = points ? `M ${fx} ${h - 4} L ${points.replace(/,/g, " ").replace(/ (\d+\.\d+) /g, " $1 ").split(" ").reduce((acc, cur, idx, arr) => { return acc; }, "")}` : "";
  // build area path properly
  const coords = points ? points.split(" ").map((p) => p.split(",")) : [];
  const areaPath = coords.length
    ? `M ${coords[0][0]} ${h - 4} L ${coords.map((c) => `${c[0]} ${c[1]}`).join(" L ")} L ${coords[coords.length - 1][0]} ${h - 4} Z`
    : "";
  const linePath = coords.length ? `M ${coords.map((c) => `${c[0]} ${c[1]}`).join(" L ")}` : "";
  const stroke = tone === "emerald" ? "#34d399" : "#94a3b8";
  const fillFrom = tone === "emerald" ? "rgba(16,185,129,0.30)" : "rgba(148,163,184,0.22)";
  const fillTo = tone === "emerald" ? "rgba(16,185,129,0)" : "rgba(148,163,184,0)";
  const gid = `lg-${id}`;
  const aid = `ag-${id}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-14 mt-2 overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.9" />
          <stop offset="100%" stopColor={stroke} stopOpacity="1" />
        </linearGradient>
        <linearGradient id={aid} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={fillFrom} />
          <stop offset="100%" stopColor={fillTo} />
        </linearGradient>
      </defs>
      {areaPath && <path d={areaPath} fill={`url(#${aid})`} />}
      {linePath && (
        <path
          d={linePath}
          fill="none"
          stroke={`url(#${gid})`}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="260"
          strokeDashoffset="260"
          style={{ animation: "sparkDraw 900ms cubic-bezier(0.22,1,0.36,1) forwards" }}
        />
      )}
      {coords.length > 0 && <circle cx={coords[coords.length - 1][0]} cy={coords[coords.length - 1][1]} r="2.6" fill={stroke} className="animate-pulse" />}
    </svg>
  );
}


export default function RightPanel({ onApprovalAction }: { onApprovalAction?: (threadId: string, approved: boolean, note?: string) => void }) {
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [traces, setTraces] = useState<TraceEntry[]>([]);
  const [approving, setApproving] = useState<Set<string>>(new Set());
  const [expandedSlack, setExpandedSlack] = useState<Set<string>>(new Set());
  const [expandedParams, setExpandedParams] = useState<Set<string>>(new Set());
  const [role, setRole] = useState<UserRole>("admin");
  const [slackMode, setSlackMode] = useState<{ slack_configured: boolean; mode: "live" | "simulated" }>({ slack_configured: false, mode: "simulated" });
  const canApprove = role === "admin";

  useEffect(() => {
    setRole(getUserRole());
    const onRole = (e: Event) => {
      const detail = (e as CustomEvent<UserRole>).detail;
      if (detail === "agent" || detail === "admin") setRole(detail);
      else setRole(getUserRole());
    };
    window.addEventListener(ROLE_EVENT, onRole as EventListener);
    return () => window.removeEventListener(ROLE_EVENT, onRole as EventListener);
  }, []);

  const fetchApprovals = useCallback(async () => {
    try {
      const data = await getApprovals();
      setApprovals(data.approvals);
    } catch {
      // silent
    }
  }, []);

  const fetchTraces = useCallback(async () => {
    try {
      const data = await getTraces(20);
      setTraces(data.traces);
    } catch {
      // silent
    }
  }, []);

  const fetchIntegrations = useCallback(async () => {
    try {
      setSlackMode(await getIntegrationStatus());
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    fetchApprovals();
    fetchTraces();
    fetchIntegrations();
    const int1 = setInterval(fetchApprovals, 5000);
    const int2 = setInterval(fetchTraces, 5000);
    const int3 = setInterval(fetchIntegrations, 10000);
    return () => { clearInterval(int1); clearInterval(int2); clearInterval(int3); };
  }, [fetchApprovals, fetchTraces, fetchIntegrations]);

  const handleApprove = async (threadId: string, approved: boolean, note?: string) => {
    if (!canApprove) return;
    setApproving((prev) => {
      const next = new Set(prev);
      next.add(threadId);
      return next;
    });
    try {
      if (onApprovalAction) {
        onApprovalAction(threadId, approved, note);
      }
      setApprovals((prev) => prev.filter((a) => a.thread_id !== threadId));
      setTimeout(() => { void fetchApprovals(); void fetchTraces(); }, 1200);
    } finally {
      setApproving((prev) => {
        const next = new Set(prev);
        next.delete(threadId);
        return next;
      });
    }
  };

  const latestRunLatency = traces[0]?.latency_ms ?? 0;
  const sessionTokens = traces.reduce((sum, t) => sum + (t.prompt_tokens || 0) + (t.completion_tokens || 0), 0);
  const sessionCost = traces.reduce((sum, t) => sum + (t.estimated_cost_usd || 0), 0);
  const latestRuns = useMemo(() => traces.slice(0, 8), [traces]);

  const handleExportAudit = useCallback(() => {
    const payload = {
      exported_at: new Date().toISOString(),
      report_type: "opsflow_audit_log",
      summary: {
        trace_count: traces.length,
        latest_run_latency_ms: latestRunLatency,
        session_tokens: sessionTokens,
        session_cost_usd: Number(sessionCost.toFixed(6)),
      },
      approvals_pending: approvals,
      traces,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    a.href = url;
    a.download = `opsflow-audit-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [approvals, latestRunLatency, sessionCost, sessionTokens, traces]);

  const [exporting, setExporting] = useState<"audit" | "compliance" | null>(null);

  const handleExportAuditPdf = useCallback(async () => {
    setExporting("audit");
    try {
      await exportAuditPdf();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed to export audit PDF");
    } finally {
      setExporting(null);
    }
  }, []);

  const handleExportCompliancePdf = useCallback(async () => {
    setExporting("compliance");
    try {
      await exportAuditPdf("opsflow-compliance-report.pdf");
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed to export compliance PDF");
    } finally {
      setExporting(null);
    }
  }, []);

  const onHoverGlow = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };

  const latencySeries = (latestRuns.length ? [...latestRuns].reverse().map((t) => Math.max(0, t.latency_ms || 0)) : [0, 0, 0, 0, 0, 0]).slice(-8);
  const tokenSeries = (latestRuns.length ? [...latestRuns].reverse().map((t) => (t.prompt_tokens || 0) + (t.completion_tokens || 0)) : [0, 0, 0, 0, 0, 0]).slice(-8);
  const costSeries = (latestRuns.length ? [...latestRuns].reverse().map((t) => Number((t.estimated_cost_usd || 0) * 1000)) : [0, 0, 0, 0, 0, 0]).slice(-8); // milli-USD for visible shape

  return (
    <div onMouseMove={onHoverGlow} className="cursor-glow lux-panel lux-noise flex flex-col h-full min-w-0 rounded-2xl border border-white/[0.08] bg-[#0C1018]/80 backdrop-blur-xl backdrop-saturate-150 overflow-hidden">
      <div className="glow-layer" />
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 space-y-4">
        <section
          id="hitl-approval-queue"
          tabIndex={-1}
          aria-label="HITL Approval Queue"
          className="space-y-3 rounded-xl scroll-mt-24 outline-none"
        >
          <div className="flex items-center justify-between">
            <h2 className="obs-label flex items-center gap-2 text-white/50 min-w-0">
              <span className="inline-block h-3.5 w-1 rounded-full bg-amber-400/70 mr-0.5"></span><ShieldAlert className="w-3.5 h-3.5 text-amber-300/80" />
              <span className="tracking-tight">HITL Approval Queue</span>
            </h2>
            <span className={`text-xs font-semibold border px-2 py-0.5 rounded-full ${approvals.length > 0 ? "border-white/[0.12] bg-white/[0.04] text-amber-300" : "border-white/[0.10] bg-white/[0.04] text-white/50"}`}>
              {approvals.length} paused
            </span>
          </div>

          {!canApprove && (
            <div className="rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-2 text-xs text-white/60 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-white/40" />
              <span>Support Agent role is view-only for approvals. Switch to Finance Admin to approve/reject.</span>
            </div>
          )}

          {approvals.length === 0 ? (
            <div className="obs-surface-subtle flex flex-col items-center justify-center py-6 text-white/50 text-xs border border-dashed border-white/[0.10] rounded-xl text-center px-3">
              <Bot className="w-8 h-8 mb-2 text-white/25" />
              No paused actions awaiting approval
            </div>
          ) : (
            <div className="space-y-3">
              {approvals.map((a) => {
                const pending = a.pending_actions[0];
                const args = pending?.tool_args || {};
                return (
                  <Card3D key={a.thread_id} maxTilt={4} className="tilt-3d animate-card-in">
                  <div className="rounded-xl border border-white/[0.10] bg-white/[0.03] backdrop-blur-xl p-4 shadow-[inset_0_1px_1px_rgba(255,255,255,0.14)] ring-1 ring-white/[0.04]">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                          <span className="text-xs font-semibold uppercase tracking-wider text-amber-300/90">Approval Required</span>
                        </div>
                        <div className="font-semibold text-white text-sm truncate">{pending?.tool_name || "Unknown tool"}</div>
                        <div className="text-xs text-white/40 truncate mt-1">thread: {a.thread_id.slice(0, 8)}…</div>
                      </div>
                      <RiskBadge />
                    </div>

                    <div className="mb-3 rounded-lg border border-white/[0.08] bg-[#06080D]/60 p-3 space-y-2">
                      {Object.keys(args).length === 0 ? (
                        <div className="text-xs text-white/40">No parameters.</div>
                      ) : Object.entries(args).map(([k, v]) => (
                        <div key={k} className={`flex items-start gap-2 text-xs ${!expandedParams.has(a.thread_id) && (k === "body" || k === "message" || k === "content") ? "line-clamp-2" : ""}`}>
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.10] text-white/50 font-mono shrink-0">{k}</span>
                          <span className="text-white/85 break-words [overflow-wrap:anywhere] leading-5 min-w-0">{typeof v === "string" ? v : JSON.stringify(v)}</span>
                        </div>
                      ))}
                      {Object.keys(args).length > 0 && (
                        <button
                          type="button"
                          onClick={() => setExpandedParams((prev) => {
                            const next = new Set(prev);
                            if (next.has(a.thread_id)) next.delete(a.thread_id);
                            else next.add(a.thread_id);
                            return next;
                          })}
                          className="text-[10px] font-medium text-white/50 hover:text-white/80"
                        >
                          {expandedParams.has(a.thread_id) ? "Show less" : "Show details"}
                        </button>
                      )}
                    </div>

                    <div className="mb-3 rounded-lg border border-white/[0.08] bg-white/[0.02]">
                      <div className="flex items-center justify-between gap-2 px-3 pt-2">
                        <span className={`inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-white/70`}>
                          <Radio className={`w-3 h-3 ${slackMode.slack_configured ? "text-emerald-300" : "text-amber-300"}`} />
                          {slackMode.slack_configured ? "Slack: Live Webhook" : "Slack: Simulated"}
                        </span>
                        <span className="text-[10px] text-white/35">HITL notifications</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedSlack((prev) => {
                          const next = new Set(prev);
                          if (next.has(a.thread_id)) next.delete(a.thread_id);
                          else next.add(a.thread_id);
                          return next;
                        })}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left"
                        aria-expanded={expandedSlack.has(a.thread_id)}
                        title="Preview the Slack manager alert payload for this HITL approval"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <BellRing className="w-3.5 h-3.5 text-white/50 shrink-0" />
                          <span className="text-xs font-medium text-white/70 truncate">View Slack Manager Alert Payload</span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded border border-white/[0.12] bg-white/[0.04] ${a.slack_alert?.status === "sent" ? "text-emerald-300" : a.slack_alert?.status === "failed" ? "text-rose-300" : "text-white/50"}`}>
                            {a.slack_alert?.status || "simulated"}
                          </span>
                        </div>
                        {expandedSlack.has(a.thread_id) ? <ChevronDown className="w-3.5 h-3.5 text-white/40" /> : <ChevronRight className="w-3.5 h-3.5 text-white/40" />}
                      </button>
                      {expandedSlack.has(a.thread_id) && (
                        <div className="px-3 pb-3 obs-divider">
                          <p className="mt-2 text-[11px] text-white/45">
                            {a.slack_alert?.status === "sent"
                              ? "Sent to Slack webhook for Finance Manager approval."
                              : a.slack_alert?.status === "failed"
                              ? `Webhook delivery failed${a.slack_alert?.error ? `: ${a.slack_alert.error}` : ""}. Payload preview below.`
                              : "SLACK_WEBHOOK_URL not configured; simulated payload preview (UI-only)."}
                          </p>
                          <pre className="mt-2 max-h-48 overflow-auto rounded-md border border-white/[0.08] bg-[#06080D]/80 p-2 text-[10px] leading-relaxed text-white/60 whitespace-pre-wrap break-words">
{JSON.stringify(a.slack_alert?.payload ?? { note: "No Slack payload captured for this approval yet." }, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => handleApprove(a.thread_id, true, "Approved via dashboard")}
                        disabled={!canApprove || approving.has(a.thread_id)}
                        title={!canApprove ? "Finance Admin role required to approve" : "Approve and execute this action"}
                        className="bg-white text-zinc-950 hover:bg-zinc-200 font-medium border border-white/20 shadow-none flex-1 px-3 py-2.5 rounded-lg text-xs disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {approving.has(a.thread_id) ? "Working..." : "Approve & Execute"}
                      </button>
                      <button
                        onClick={() => handleApprove(a.thread_id, false, "Rejected via dashboard")}
                        disabled={!canApprove || approving.has(a.thread_id)}
                        title={!canApprove ? "Finance Admin role required to reject" : "Reject this action"}
                        className="obs-btn-glass flex-1 px-3 py-2.5 rounded-lg text-xs font-medium disabled:opacity-50"
                      >
                        <TriangleAlert className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                  </Card3D>
                );
              })}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div className="space-y-1">
              <h2 className="obs-label flex items-center gap-2 text-white/50">
                <ClipboardList className="w-3.5 h-3.5 text-white/40" />
                Execution Trace & Cost
              </h2>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.10] bg-white/[0.03] px-2 py-0.5 text-[11px] font-medium text-white/55">
                <ShieldCheck className="w-3 h-3 text-white/50" />
                Shield: PII Redaction Active
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="tilt-3d animate-fade-slide-up rounded-xl border border-white/[0.08] bg-white/[0.03] backdrop-blur-xl backdrop-saturate-150 p-2.5 min-w-0 transition-colors hover:border-white/[0.14]" style={{ animationDelay: "0ms" }}>
              <div className="flex items-center gap-1.5 text-[10px] text-white/45 uppercase tracking-[0.08em] mb-1.5 leading-tight">
                <Clock3 className="w-3.5 h-3.5 text-white/50" />
                Latency
              </div>
              <div className="text-lg font-mono tabular-nums font-semibold tracking-tight text-white/90 truncate">{formatLatency(latestRunLatency)}</div>
              <AreaSpark values={latencySeries} tone="emerald" id="latency" />
              <div className="text-[10px] text-white/35 mt-1 tracking-tight truncate">most recent trace</div>
            </div>
            <div className="tilt-3d animate-fade-slide-up rounded-xl border border-white/[0.08] bg-white/[0.03] backdrop-blur-xl backdrop-saturate-150 p-2.5 min-w-0 transition-colors hover:border-white/[0.14]" style={{ animationDelay: "60ms" }}>
              <div className="flex items-center gap-1.5 text-[10px] text-white/45 uppercase tracking-[0.08em] mb-1.5 leading-tight">
                <Zap className="w-3.5 h-3.5 text-white/50" />
                Tokens
              </div>
              <div className="text-xl font-mono tabular-nums font-semibold tracking-tight text-white/90">{sessionTokens.toLocaleString()}</div>
              <AreaSpark values={tokenSeries} tone="neutral" id="tokens" />
              <div className="text-[10px] text-white/35 mt-1 tracking-tight truncate">prompt + completion</div>
            </div>
            <div className="tilt-3d animate-fade-slide-up rounded-xl border border-white/[0.08] bg-white/[0.03] backdrop-blur-xl backdrop-saturate-150 p-2.5 min-w-0 transition-colors hover:border-white/[0.14]" style={{ animationDelay: "120ms" }}>
              <div className="flex items-center gap-1.5 text-[10px] text-white/45 uppercase tracking-[0.08em] mb-1.5 leading-tight">
                <DollarSign className="w-3.5 h-3.5 text-white/50" />
                Session Cost
              </div>
              <div className="text-lg font-mono tabular-nums font-semibold tracking-tight text-white/90 truncate">${sessionCost.toFixed(4)}</div>
              <AreaSpark values={costSeries} tone="neutral" id="cost" />
              <div className="text-[10px] text-white/35 mt-1 tracking-tight truncate">estimated USD</div>
            </div>
          </div>

          <div className="obs-surface-subtle tilt-3d rounded-xl overflow-hidden">
            <div className="px-3 py-2 obs-divider flex items-center justify-between bg-white/[0.03] gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-white/60 tracking-tight">Audit Log</span>
              <span className="text-xs text-white/35">latest 8 runs</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="text-white/40 uppercase tracking-tight bg-white/[0.03]">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Step</th>
                    <th className="px-3 py-2.5 font-medium">Latency</th>
                    <th className="px-3 py-2.5 font-medium">Tokens</th>
                    <th className="px-3 py-2.5 font-medium">Cost</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {latestRuns.length === 0 ? (
                    <tr><td colSpan={5} className="px-3 py-8 text-center text-white/50">No traces yet</td></tr>
                  ) : (
                    latestRuns.map((t) => {
                      const label = formatStepName(t.step_name);
                      const totalTokens = (t.prompt_tokens || 0) + (t.completion_tokens || 0);
                      return (
                        <tr key={t.id} className="obs-divider last:border-0 hover:bg-white/[0.03] transition-colors animate-fade-slide-up">
                          <td className="px-3 py-2.5">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold ${stepBadgeClass(label)}`}>
                              {label}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-white/80 font-mono">{formatLatency(t.latency_ms)}</td>
                          <td className="px-3 py-2.5 text-white/60 font-mono">{totalTokens.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-white/60 font-mono">${(t.estimated_cost_usd || 0).toFixed(4)}</td>
                          <td className="px-3 py-2.5">
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border border-white/[0.12] bg-white/[0.04] text-white/70`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${t.status === "ok" ? "bg-emerald-400" : "bg-white/30"}`} />
                              {t.status || "ok"}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div className="p-3 obs-divider bg-[#06080D]/60 backdrop-blur-xl text-[11px] text-white/40 leading-relaxed">
        <span className="tracking-tight">Human-in-the-Loop gate active.</span> Sensitive actions (refunds &gt; $500, outbound email) pause for operator approval.
      </div>
      <div className="sticky bottom-0 z-10 obs-divider bg-[#0C1018]/95 backdrop-blur-xl px-3 py-2">
        <div className="obs-label text-white/50 mb-1.5">Compliance &amp; Telemetry Reports</div>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => { void handleExportAuditPdf(); }}
            disabled={exporting !== null}
            aria-busy={exporting === "audit"}
            className="obs-btn-glass px-2 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
            title="Download detailed Execution Trace & Audit Log PDF"
          >
            <Download className="w-3.5 h-3.5 text-white/60" />
            {exporting === "audit" ? "Generating..." : "Audit PDF"}
          </button>
          <button
            onClick={() => { void handleExportCompliancePdf(); }}
            disabled={exporting !== null}
            aria-busy={exporting === "compliance"}
            className="obs-btn-primary px-2 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
            title="Download Executive Compliance & Governance Summary PDF"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting === "compliance" ? "Generating..." : "Compliance PDF"}
          </button>
        </div>
      </div>
    </div>
  );
}










