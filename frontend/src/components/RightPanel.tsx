"use client";

import { Bot, CheckCircle2, ClipboardList, Clock3, DollarSign, ShieldAlert, TriangleAlert, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getApprovals, getTraces, ApprovalItem, TraceEntry } from "@/lib/api";

function RiskBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-amber-400/30 bg-amber-500/10 text-amber-300">
      <TriangleAlert className="w-2.5 h-2.5" />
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
    case "HITL Pause": return "bg-amber-500/10 text-amber-300 border-amber-500/25";
    case "PDF Ingest": return "bg-cyan-500/10 text-cyan-300 border-cyan-500/25";
    case "RAG Search": return "bg-indigo-500/10 text-indigo-300 border-indigo-500/25";
    case "CRM Lookup": return "bg-blue-500/10 text-blue-300 border-blue-500/25";
    case "Refund Action": return "bg-rose-500/10 text-rose-300 border-rose-500/25";
    case "Email Action": return "bg-violet-500/10 text-violet-300 border-violet-500/25";
    default: return "bg-slate-800/80 text-slate-300 border-slate-700";
  }
}

export default function RightPanel({ onApprovalAction }: { onApprovalAction?: (threadId: string, approved: boolean, note?: string) => void }) {
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [traces, setTraces] = useState<TraceEntry[]>([]);
  const [approving, setApproving] = useState<Set<string>>(new Set());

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

  useEffect(() => {
    fetchApprovals();
    fetchTraces();
    const int1 = setInterval(fetchApprovals, 5000);
    const int2 = setInterval(fetchTraces, 5000);
    return () => { clearInterval(int1); clearInterval(int2); };
  }, [fetchApprovals, fetchTraces]);

  const handleApprove = async (threadId: string, approved: boolean, note?: string) => {
    setApproving((prev) => {
      const next = new Set(prev);
      next.add(threadId);
      return next;
    });
    try {
      if (onApprovalAction) {
        onApprovalAction(threadId, approved, note);
      }
      // Optimistically remove; stream/refresh will reconcile.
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

  return (
    <div className="flex flex-col h-full border-l border-slate-800 bg-slate-950/50 backdrop-blur-sm overflow-hidden">
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <ShieldAlert className="w-3 h-3 text-amber-400" />
              HITL Approval Queue
            </h2>
            <span className={`text-[10px] font-medium border px-2 py-0.5 rounded-full ${approvals.length > 0 ? "border-amber-500/30 bg-amber-500/10 text-amber-300" : "border-slate-700 bg-slate-900 text-slate-400"}`}>
              {approvals.length} paused
            </span>
          </div>

          {approvals.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-slate-500 text-xs border border-dashed border-slate-800 rounded-xl bg-slate-900/20">
              <Bot className="w-8 h-8 mb-2 text-slate-700" />
              No paused actions awaiting approval
            </div>
          ) : (
            <div className="space-y-3">
              {approvals.map((a) => {
                const pending = a.pending_actions[0];
                const args = pending?.tool_args || {};
                return (
                  <div key={a.thread_id} className="rounded-xl border border-amber-500/40 bg-slate-900/70 p-3.5 shadow-[0_0_0_1px_rgba(245,158,11,0.12),0_0_24px_rgba(245,158,11,0.08)]">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">Approval Required</span>
                        </div>
                        <div className="font-semibold text-slate-100 text-sm truncate">{pending?.tool_name || "Unknown tool"}</div>
                        <div className="text-[10px] text-slate-500 truncate mt-0.5">thread: {a.thread_id.slice(0, 8)}…</div>
                      </div>
                      <RiskBadge />
                    </div>

                    <div className="mb-3 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 space-y-1.5">
                      {Object.keys(args).length === 0 ? (
                        <div className="text-[11px] text-slate-500">No parameters.</div>
                      ) : Object.entries(args).map(([k, v]) => (
                        <div key={k} className="flex items-start gap-2 text-[11px]">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800/80 border border-slate-700/70 text-slate-400 font-mono shrink-0">{k}</span>
                          <span className="text-slate-200 break-all leading-5">{typeof v === "string" ? v : JSON.stringify(v)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => handleApprove(a.thread_id, true, "Approved via dashboard")}
                        disabled={approving.has(a.thread_id)}
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {approving.has(a.thread_id) ? "Working..." : "Approve & Execute"}
                      </button>
                      <button
                        onClick={() => handleApprove(a.thread_id, false, "Rejected via dashboard")}
                        disabled={approving.has(a.thread_id)}
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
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
          <div className="flex items-center gap-2">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <ClipboardList className="w-3 h-3" />
              Execution Trace & Cost
            </h2>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-white/10 bg-slate-900/70 backdrop-blur-md p-3 shadow-sm">
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400 uppercase tracking-tight mb-2">
                <Clock3 className="w-3 h-3 text-cyan-400" />
                Latest Run Latency
              </div>
              <div className="text-xl font-mono font-bold text-cyan-300">{formatLatency(latestRunLatency)}</div>
              <div className="text-[10px] text-slate-500 mt-1">most recent trace</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900/70 backdrop-blur-md p-3 shadow-sm">
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400 uppercase tracking-tight mb-2">
                <Zap className="w-3 h-3 text-indigo-400" />
                Session Tokens
              </div>
              <div className="text-xl font-mono font-bold text-indigo-300">{sessionTokens.toLocaleString()}</div>
              <div className="text-[10px] text-slate-500 mt-1">prompt + completion</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900/70 backdrop-blur-md p-3 shadow-sm">
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400 uppercase tracking-tight mb-2">
                <DollarSign className="w-3 h-3 text-emerald-400" />
                Session Cost ($USD)
              </div>
              <div className="text-xl font-mono font-bold text-emerald-300">${sessionCost.toFixed(4)}</div>
              <div className="text-[10px] text-slate-500 mt-1">estimated</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
            <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Audit Log</span>
              <span className="text-[10px] text-slate-500">latest 8 runs</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[10px]">
                <thead className="text-slate-500 uppercase tracking-tighter bg-slate-950/40">
                  <tr>
                    <th className="px-3 py-2 font-medium">Step</th>
                    <th className="px-3 py-2 font-medium">Latency</th>
                    <th className="px-3 py-2 font-medium">Tokens</th>
                    <th className="px-3 py-2 font-medium">Cost</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {latestRuns.length === 0 ? (
                    <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">No traces yet</td></tr>
                  ) : (
                    latestRuns.map((t) => {
                      const label = formatStepName(t.step_name);
                      const totalTokens = (t.prompt_tokens || 0) + (t.completion_tokens || 0);
                      return (
                        <tr key={t.id} className="border-t border-slate-800/70 hover:bg-slate-800/20 transition-colors">
                          <td className="px-3 py-2">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[9px] font-semibold ${stepBadgeClass(label)}`}>
                              {label}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-300 font-mono">{formatLatency(t.latency_ms)}</td>
                          <td className="px-3 py-2 text-slate-400 font-mono">{totalTokens.toLocaleString()}</td>
                          <td className="px-3 py-2 text-slate-400 font-mono">${(t.estimated_cost_usd || 0).toFixed(4)}</td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium border ${t.status === "ok" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : "bg-slate-800 text-slate-400 border-slate-700/30"}`}>
                              <span className={`w-1 h-1 rounded-full ${t.status === "ok" ? "bg-emerald-400" : "bg-slate-500"}`} />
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

      <div className="p-4 border-t border-slate-800 bg-slate-950/80 text-[10px] text-slate-500 leading-relaxed">
        Human-in-the-Loop: sensitive actions (refunds &gt; $500, outbound emails) pause before execution. Approve or reject from this queue.
      </div>
    </div>
  );
}
