"use client";

import { BellRing, Bot, CheckCircle2, ChevronDown, ChevronRight, ClipboardList, Clock3, DollarSign, Download, Lock, Radio, ShieldAlert, ShieldCheck, TriangleAlert, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { exportAuditPdf, exportCompliancePdf, getApprovals, getIntegrationStatus, getTraces, getUserRole, ROLE_EVENT, type ApprovalItem, type TraceEntry, type UserRole } from "@/lib/api";

function RiskBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border border-pink-400/30 bg-pink-500/10 text-pink-300">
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
    case "HITL Pause": return "bg-pink-500/10 text-pink-300 border-pink-500/25";
    case "PDF Ingest": return "bg-emerald-500/10 text-emerald-300 border-emerald-500/25";
    case "RAG Search": return "bg-emerald-500/12 text-emerald-200 border-emerald-400/30";
    case "CRM Lookup": return "bg-sky-500/10 text-sky-300 border-sky-500/25";
    case "Refund Action": return "bg-fuchsia-500/10 text-fuchsia-300 border-fuchsia-500/25";
    case "Email Action": return "bg-violet-500/10 text-violet-300 border-violet-500/25";
    default: return "bg-emerald-950/50 text-emerald-100/75 border-emerald-500/20";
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
  tone: "emerald" | "pink" | "yellow";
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
  const stroke = tone === "emerald" ? "#34d399" : tone === "pink" ? "#f472b6" : "#facc15";
  const fillFrom = tone === "emerald" ? "rgba(16,185,129,0.35)" : tone === "pink" ? "rgba(236,72,153,0.35)" : "rgba(250,204,21,0.35)";
  const fillTo = tone === "emerald" ? "rgba(16,185,129,0)" : tone === "pink" ? "rgba(236,72,153,0)" : "rgba(250,204,21,0)";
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

  const handleExportAuditPdf = useCallback(async () => {
    try {
      await exportAuditPdf();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed to export audit PDF");
    }
  }, []);

  const handleExportCompliancePdf = useCallback(async () => {
    try {
      await exportCompliancePdf();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed to export compliance PDF");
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
    <div onMouseMove={onHoverGlow} className="cursor-glow lux-panel lux-noise flex flex-col h-full min-w-0 rounded-2xl border border-yellow-400/20 bg-yellow-400/[0.04] backdrop-blur-xl backdrop-saturate-150 overflow-hidden shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_12px_32px_rgba(0,0,0,0.22),0_0_40px_rgba(250,204,21,0.06)]">
      <div className="glow-layer" />
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 space-y-4">
        <section
          id="hitl-approval-queue"
          tabIndex={-1}
          aria-label="HITL Approval Queue"
          className="space-y-3 rounded-xl scroll-mt-24 outline-none"
        >
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-pink-400 min-w-0">
              <span className="inline-block h-3.5 w-1 rounded-full bg-pink-500 mr-0.5"></span><ShieldAlert className="w-3.5 h-3.5 text-pink-400" />
              <span className="tracking-tight">HITL Approval Queue</span>
            </h2>
            <span className={`text-xs font-semibold border px-2 py-0.5 rounded-full ${approvals.length > 0 ? "border-pink-500/40 bg-pink-500/15 text-pink-200 shadow-[0_0_12px_rgba(236,72,153,0.12)]" : "border-emerald-500/20 bg-[#0b221a] text-emerald-100/75"}`}>
              {approvals.length} paused
            </span>
          </div>

          {!canApprove && (
            <div className="rounded-lg border border-emerald-500/20 bg-[#0b221a]/75 px-3 py-2 text-xs text-emerald-100/75 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-pink-300" />
              <span>Support Agent role is view-only for approvals. Switch to Finance Admin to approve/reject.</span>
            </div>
          )}

          {approvals.length === 0 ? (
            <div className="glass-card flex flex-col items-center justify-center py-6 text-emerald-100/75 text-xs border border-dashed border-white/20 rounded-xl text-center px-3">
              <Bot className="w-8 h-8 mb-2 text-slate-600" />
              No paused actions awaiting approval
            </div>
          ) : (
            <div className="space-y-3">
              {approvals.map((a) => {
                const pending = a.pending_actions[0];
                const args = pending?.tool_args || {};
                return (
                  <div key={a.thread_id} className="tilt-3d animate-fade-slide-up rounded-xl border border-pink-400/35 bg-pink-500/[0.08] backdrop-blur-xl p-4 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_10px_24px_rgba(236,72,153,0.12)] ring-1 ring-pink-500/10">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                          <span className="text-xs font-semibold uppercase tracking-wider text-pink-300">Approval Required</span>
                        </div>
                        <div className="font-semibold text-emerald-50 text-sm truncate">{pending?.tool_name || "Unknown tool"}</div>
                        <div className="text-xs text-emerald-200/60 truncate mt-1">thread: {a.thread_id.slice(0, 8)}…</div>
                      </div>
                      <RiskBadge />
                    </div>

                    <div className="mb-3 rounded-lg border border-emerald-500/20 bg-[#06140f]/75 p-3 space-y-2">
                      {Object.keys(args).length === 0 ? (
                        <div className="text-xs text-emerald-200/60">No parameters.</div>
                      ) : Object.entries(args).map(([k, v]) => (
                        <div key={k} className={`flex items-start gap-2 text-xs ${!expandedParams.has(a.thread_id) && (k === "body" || k === "message" || k === "content") ? "line-clamp-2" : ""}`}>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/20 text-emerald-100/75 font-mono shrink-0">{k}</span>
                          <span className="text-emerald-50/90 break-words [overflow-wrap:anywhere] leading-5 min-w-0">{typeof v === "string" ? v : JSON.stringify(v)}</span>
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
                          className="text-[10px] font-medium text-emerald-300 hover:text-emerald-200"
                        >
                          {expandedParams.has(a.thread_id) ? "Show less" : "Show details"}
                        </button>
                      )}
                    </div>

                    <div className="mb-3 rounded-lg border border-sky-500/20 bg-sky-500/5">
                      <div className="flex items-center justify-between gap-2 px-3 pt-2">
                        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${slackMode.slack_configured ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200" : "border-amber-400/35 bg-amber-500/10 text-amber-200"}`}>
                          <Radio className="w-3 h-3" />
                          {slackMode.slack_configured ? "Slack: Live Webhook" : "Slack: Simulated"}
                        </span>
                        <span className="text-[10px] text-emerald-200/50">HITL notifications</span>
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
                          <BellRing className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                          <span className="text-xs font-medium text-sky-200 truncate">View Slack Manager Alert Payload</span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded border ${a.slack_alert?.status === "sent" ? "border-emerald-500/30 text-emerald-300 bg-emerald-500/10" : a.slack_alert?.status === "failed" ? "border-rose-500/30 text-rose-300 bg-rose-500/10" : "border-amber-500/30 text-pink-300 bg-pink-500/10"}`}>
                            {a.slack_alert?.status || "simulated"}
                          </span>
                        </div>
                        {expandedSlack.has(a.thread_id) ? <ChevronDown className="w-3.5 h-3.5 text-emerald-200/60" /> : <ChevronRight className="w-3.5 h-3.5 text-emerald-200/60" />}
                      </button>
                      {expandedSlack.has(a.thread_id) && (
                        <div className="px-3 pb-3 border-t border-sky-500/10">
                          <p className="mt-2 text-[11px] text-emerald-200/60">
                            {a.slack_alert?.status === "sent"
                              ? "Sent to Slack webhook for Finance Manager approval."
                              : a.slack_alert?.status === "failed"
                              ? `Webhook delivery failed${a.slack_alert?.error ? `: ${a.slack_alert.error}` : ""}. Payload preview below.`
                              : "SLACK_WEBHOOK_URL not configured; simulated payload preview (UI-only)."}
                          </p>
                          <pre className="mt-2 max-h-48 overflow-auto rounded-md border border-emerald-500/15 bg-[#06140f]/85 p-2 text-[10px] leading-relaxed text-emerald-100/75 whitespace-pre-wrap break-words">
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
                        className="btn-sheen flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-pink-400/45 bg-gradient-to-r from-pink-600 to-fuchsia-600 hover:from-pink-500 hover:to-fuchsia-500 text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300 shadow-lg shadow-pink-500/25 hover:-translate-y-0.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {approving.has(a.thread_id) ? "Working..." : "Approve & Execute"}
                      </button>
                      <button
                        onClick={() => handleApprove(a.thread_id, false, "Rejected via dashboard")}
                        disabled={!canApprove || approving.has(a.thread_id)}
                        title={!canApprove ? "Finance Admin role required to reject" : "Reject this action"}
                        className="btn-sheen flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-rose-500/10 text-rose-200 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300 hover:-translate-y-0.5"
                      >
                        <TriangleAlert className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div className="space-y-1">
              <h2 className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-100/75">
                <ClipboardList className="w-3.5 h-3.5 text-yellow-300" />
                Execution Trace & Cost
              </h2>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-yellow-400/40 bg-yellow-400/15 px-2 py-0.5 text-[11px] font-semibold text-yellow-200 shadow-[0_0_14px_rgba(250,204,21,0.10)]">
                <ShieldCheck className="w-3 h-3 text-yellow-300" />
                Shield: PII Redaction Active
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="tilt-3d animate-fade-slide-up rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] backdrop-blur-xl backdrop-saturate-150 p-2.5 min-w-0 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_10px_24px_rgba(16,185,129,0.10)]" style={{ animationDelay: "0ms" }}>
              <div className="flex items-center gap-1.5 text-[10px] text-emerald-100/75 uppercase tracking-[0.08em] mb-1.5 leading-tight">
                <Clock3 className="w-3.5 h-3.5 text-emerald-300" />
                Latency
              </div>
              <div className="text-lg font-mono tabular-nums font-semibold tracking-tight text-emerald-50 truncate">{formatLatency(latestRunLatency)}</div>
              <AreaSpark values={latencySeries} tone="emerald" id="latency" />
              <div className="text-[10px] text-emerald-200/55 mt-1 tracking-tight truncate">most recent trace</div>
            </div>
            <div className="tilt-3d animate-fade-slide-up rounded-xl border border-pink-400/20 bg-pink-500/[0.06] backdrop-blur-xl backdrop-saturate-150 p-2.5 min-w-0 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_10px_24px_rgba(236,72,153,0.10)]" style={{ animationDelay: "60ms" }}>
              <div className="flex items-center gap-1.5 text-[10px] text-pink-100/75 uppercase tracking-[0.08em] mb-1.5 leading-tight">
                <Zap className="w-3.5 h-3.5 text-pink-300" />
                Tokens
              </div>
              <div className="text-xl font-mono tabular-nums font-semibold tracking-tight text-emerald-50">{sessionTokens.toLocaleString()}</div>
              <AreaSpark values={tokenSeries} tone="pink" id="tokens" />
              <div className="text-[10px] text-pink-100/55 mt-1 tracking-tight truncate">prompt + completion</div>
            </div>
            <div className="tilt-3d animate-fade-slide-up rounded-xl border border-yellow-400/30 bg-yellow-400/[0.08] backdrop-blur-xl backdrop-saturate-150 p-2.5 min-w-0 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2),0_10px_24px_rgba(250,204,21,0.12)]" style={{ animationDelay: "120ms" }}>
              <div className="flex items-center gap-1.5 text-[10px] text-yellow-100/80 uppercase tracking-[0.08em] mb-1.5 leading-tight">
                <DollarSign className="w-3.5 h-3.5 text-yellow-300" />
                Session Cost
              </div>
              <div className="text-lg font-mono tabular-nums font-semibold tracking-tight text-yellow-300 drop-shadow-[0_0_12px_rgba(250,204,21,0.35)] truncate">${sessionCost.toFixed(4)}</div>
              <AreaSpark values={costSeries} tone="yellow" id="cost" />
              <div className="text-[10px] text-yellow-100/55 mt-1 tracking-tight truncate">estimated USD</div>
            </div>
          </div>

          <div className="glass-card tilt-3d rounded-xl border border-white/15 overflow-hidden">
            <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between bg-white/[0.03] gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-100/75 tracking-tight">Audit Log</span>
              <span className="text-xs text-emerald-200/60">latest 8 runs</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="text-yellow-100/65 uppercase tracking-tight bg-yellow-400/[0.05]">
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
                    <tr><td colSpan={5} className="px-3 py-8 text-center text-emerald-100/75">No traces yet</td></tr>
                  ) : (
                    latestRuns.map((t) => {
                      const label = formatStepName(t.step_name);
                      const totalTokens = (t.prompt_tokens || 0) + (t.completion_tokens || 0);
                      return (
                        <tr key={t.id} className="border-t border-white/10 hover:bg-white/[0.04] transition-colors animate-fade-slide-up">
                          <td className="px-3 py-2.5">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold ${stepBadgeClass(label)}`}>
                              {label}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-emerald-50/90 font-mono">{formatLatency(t.latency_ms)}</td>
                          <td className="px-3 py-2.5 text-emerald-100/75 font-mono">{totalTokens.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-emerald-100/75 font-mono">${(t.estimated_cost_usd || 0).toFixed(4)}</td>
                          <td className="px-3 py-2.5">
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${t.status === "ok" ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20" : "bg-emerald-950/60 text-emerald-100/75 border-emerald-500/20"}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${t.status === "ok" ? "bg-emerald-400" : "bg-slate-500"}`} />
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

      <div className="p-3 border-t border-white/10 bg-black/10 backdrop-blur-xl text-[11px] text-emerald-200/60 leading-relaxed">
        <span className="tracking-tight">Human-in-the-Loop gate active.</span> Sensitive actions (refunds &gt; $500, outbound email) pause for operator approval.
      </div>
      <div className="sticky bottom-0 z-10 border-t border-white/10 bg-[#06140f]/95 backdrop-blur-xl px-3 py-2">
        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-100/75 mb-1.5">Execution Trace &amp; Cost Exports</div>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => { void handleExportAuditPdf(); }}
            className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100 text-xs font-semibold transition-all duration-300 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)] whitespace-nowrap"
            title="Download detailed Execution Trace & Audit Log PDF"
          >
            <Download className="w-3.5 h-3.5 text-emerald-300" />
            Audit PDF
          </button>
          <button
            onClick={() => { void handleExportCompliancePdf(); }}
            className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-pink-500/40 bg-gradient-to-r from-pink-600 to-fuchsia-600 hover:from-pink-500 hover:to-fuchsia-500 text-white text-xs font-medium transition-colors shadow-lg shadow-pink-500/25 whitespace-nowrap"
            title="Download Executive Compliance & Governance Summary PDF"
          >
            <Download className="w-3.5 h-3.5 text-pink-100" />
            Compliance PDF
          </button>
        </div>
      </div>
    </div>
  );
}










