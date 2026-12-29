"use client";

import { Bot, CheckCircle2, ClipboardList, ShieldAlert, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { approveAction, getApprovals, getTraces, ApprovalItem, TraceEntry } from "@/lib/api";

function RiskBadge({ level }: { level: "low" | "medium" | "high" }) {
  const colors: Record<string, string> = {
    low: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    medium: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    high: "bg-rose-500/10 text-rose-400 border-rose-500/20",
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border ${colors[level]}`}>
      {level === "high" ? <TriangleAlert className="w-2.5 h-2.5" /> : null}
      {level.charAt(0).toUpperCase() + level.slice(1)}
    </span>
  );
}

export default function RightPanel() {
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [traces, setTraces] = useState<TraceEntry[]>([]);
  const [loading, setLoading] = useState(false);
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
      await approveAction(threadId, approved, note);
      await fetchApprovals();
      await fetchTraces();
    } catch {
      alert(approved ? "Approval failed" : "Rejection failed");
    } finally {
      setApproving((prev) => {
        const next = new Set(prev);
        next.delete(threadId);
        return next;
      });
    }
  };

  const totalLatency = traces.reduce((sum, t) => sum + t.latency_ms, 0);
  const totalTokens = traces.reduce((sum, t) => sum + t.prompt_tokens + t.completion_tokens, 0);
  const totalCost = traces.reduce((sum, t) => sum + t.estimated_cost_usd, 0);

  return (
    <div className="flex flex-col h-full border-l border-slate-800 bg-slate-950/50 backdrop-blur-sm overflow-hidden">
      {/* HITL Approval Queue */}
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <ShieldAlert className="w-3 h-3 text-rose-400" />
              HITL Approval Queue
            </h2>
            <span className="text-[10px] font-medium border border-slate-700 bg-slate-900 px-2 py-0.5 rounded text-slate-400">
              {approvals.length} paused
            </span>
          </div>

          {approvals.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-slate-500 text-xs">
              <Bot className="w-8 h-8 mb-2 text-slate-700" />
              No paused actions awaiting approval
            </div>
          ) : (
            <div className="space-y-3">
              {approvals.map((a) => {
                const pending = a.pending_actions[0];
                return (
                  <div key={a.thread_id} className="rounded-lg border border-slate-700 bg-slate-900/50 p-3">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex-1">
                        <div className="font-medium text-slate-200 text-sm">{pending?.tool_name || "Unknown tool"}</div>
                        <div className="text-[10px] text-slate-500 truncate max-w-[200px]">{pending?.tool_call_id || "—"}</div>
                      </div>
                      <RiskBadge level="high" />
                    </div>

                    <div className="mb-2 p-2 rounded border border-slate-800 bg-slate-950 text-xs text-slate-300 font-mono overflow-x-auto">
                      {JSON.stringify(pending?.tool_args || {}, null, 2)}
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => handleApprove(a.thread_id, true, "Approved via dashboard")}
                        disabled={approving.has(a.thread_id)}
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Approve
                      </button>
                      <button
                        onClick={() => handleApprove(a.thread_id, false, "Rejected via dashboard")}
                        disabled={approving.has(a.thread_id)}
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        <TriangleAlert className="w-3 h-3" />
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Traces / Cost Inspector */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <ClipboardList className="w-3 h-3" />
              Execution Trace & Cost
            </h2>
          </div>

          {/* Metric cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-800 bg-slate-900 p-3">
              <div className="text-[10px] text-slate-500 uppercase tracking-tighter">Total Latency</div>
              <div className="text-xl font-mono font-bold text-cyan-400">{totalLatency} ms</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900 p-3">
              <div className="text-[10px] text-slate-500 uppercase tracking-tighter">Tokens</div>
              <div className="text-xl font-mono font-bold text-blue-400">{totalTokens.toLocaleString()}</div>
            </div>
            <div className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 p-3">
              <div className="flex justify-between">
                <div className="text-[10px] text-slate-500 uppercase tracking-tighter">Estimated Cost</div>
                <div className="text-sm font-mono font-bold text-emerald-400">${totalCost.toFixed(4)}</div>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[10px]">
              <thead className="text-slate-500 uppercase tracking-tighter">
                <tr>
                  <th className="pb-2 text-left w-1/3">Step</th>
                  <th className="pb-2 text-left w-1/6">Latency</th>
                  <th className="pb-2 text-left w-1/6">Tokens</th>
                  <th className="pb-2 text-left w-1/6">Cost</th>
                  <th className="pb-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {traces.length === 0 ? (
                  <tr><td colSpan={5} className="py-4 text-center text-slate-500">No traces yet</td></tr>
                ) : (
                  traces.map((t) => (
                    <tr key={t.id} className="border-b border-slate-800/50 hover:bg-slate-900/30 transition-colors">
                      <td className="py-1.5 text-slate-300 truncate max-w-[120px]">{t.step_name}</td>
                      <td className="py-1.5 text-slate-400 font-mono">{t.latency_ms} ms</td>
                      <td className="py-1.5 text-slate-400 font-mono">{t.prompt_tokens + t.completion_tokens}</td>
                      <td className="py-1.5 text-slate-400 font-mono">${t.estimated_cost_usd.toFixed(4)}</td>
                      <td className="py-1.5">
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium border ${t.status === "ok" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : "bg-slate-700 text-slate-400 border-slate-700/30"}`}>
                          {t.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="p-4 border-t border-slate-800 bg-slate-950/80 text-[10px] text-slate-500 leading-relaxed">
        Human-in-the-Loop: sensitive actions (refunds &gt; $500, outbound emails) pause before execution. Approve or reject from this queue.
      </div>
    </div>
  );
}
