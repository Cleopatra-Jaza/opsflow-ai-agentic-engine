"use client";

import { useCallback, useState } from "react";
import Header from "@/components/Header";
import LeftPanel from "@/components/LeftPanel";
import CenterPanel from "@/components/CenterPanel";
import RightPanel from "@/components/RightPanel";
import { CitationInspector } from "@/components/CitationInspector";

type PendingApproval = {
  threadId: string;
  toolName: string;
  toolArgs: Record<string, unknown>;
} | null;

type DemoPromptTrigger = { id: number; prompt: string } | null;
type ApprovalTrigger = { id: number; threadId: string; approved: boolean; note?: string } | null;

export default function Page() {
  const [pendingApproval, setPendingApproval] = useState<PendingApproval>(null);
  const [citationOpen, setCitationOpen] = useState(false);
  const [activeCitation, setActiveCitation] = useState<{
    citation: string;
    pageNumber: number;
    sectionHeader: string | null;
    filename: string;
    content: string;
    rerankScore: number;
  } | null>(null);
  const [demoPrompt, setDemoPrompt] = useState<DemoPromptTrigger>(null);
  const [approvalTrigger, setApprovalTrigger] = useState<ApprovalTrigger>(null);

  const handleSendMessage = useCallback((message: string) => {
    setDemoPrompt({ id: Date.now() + Math.floor(Math.random() * 1000), prompt: message });
  }, []);

  const handleApprovalRequired = useCallback((threadId: string, toolName: string, toolArgs: Record<string, unknown>) => {
    setPendingApproval({ threadId, toolName, toolArgs });
  }, []);

  const handleViewCitation = useCallback((citation: { citation: string; pageNumber: number; sectionHeader: string | null; filename: string; content: string; rerankScore: number }) => {
    setActiveCitation(citation);
    setCitationOpen(true);
  }, []);

  const queueApproval = useCallback((threadId: string, approved: boolean, note?: string) => {
    setApprovalTrigger({ id: Date.now() + Math.floor(Math.random() * 1000), threadId, approved, note });
    setPendingApproval(null);
  }, []);

  return (
    <div className="flex flex-col h-full bg-slate-950">
      <Header />

      <main className="flex-1 overflow-hidden flex">
        <LeftPanel onSendMessage={handleSendMessage} onLoadDemo={() => {}} />
        <CenterPanel
          onApprovalRequired={handleApprovalRequired}
          externalPrompt={demoPrompt}
          onExternalPromptConsumed={() => setDemoPrompt(null)}
          onCitationClick={handleViewCitation}
          approvalTrigger={approvalTrigger}
          onApprovalTriggerConsumed={() => setApprovalTrigger(null)}
        />
        <RightPanel onApprovalAction={queueApproval} />
      </main>

      {pendingApproval && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setPendingApproval(null)} />
          <div className="relative w-full max-w-md bg-slate-900 border border-amber-500/30 rounded-xl shadow-2xl ring-1 ring-amber-500/20">
            <div className="p-4 border-b border-slate-800">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-amber-300">Human Approval Required</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-amber-500/30 bg-amber-500/10 text-amber-300">HIGH RISK</span>
              </div>
              <p className="text-xs text-slate-400 mt-1 font-mono">{pendingApproval.toolName}</p>
            </div>
            <div className="p-4 space-y-3">
              <div className="text-[11px] text-slate-400">
                Sensitive action paused by HITL safety gate. Review parameters before execution.
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-1.5">
                {Object.entries(pendingApproval.toolArgs).map(([k, v]) => (
                  <div key={k} className="flex items-start gap-2 text-[11px]">
                    <span className="text-slate-500 min-w-[90px] shrink-0">{k}</span>
                    <span className="text-slate-200 font-mono break-all">{typeof v === "string" ? v : JSON.stringify(v)}</span>
                  </div>
                ))}
                {Object.keys(pendingApproval.toolArgs).length === 0 && <div className="text-[11px] text-slate-500">No parameters.</div>}
              </div>
            </div>
            <div className="px-4 py-3 border-t border-slate-800 flex gap-2">
              <button
                onClick={() => { queueApproval(pendingApproval.threadId, false, "Rejected via dashboard modal"); }}
                className="flex-1 px-3 py-2 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold transition-colors"
              >
                Reject
              </button>
              <button
                onClick={() => { queueApproval(pendingApproval.threadId, true, "Approved via dashboard modal"); }}
                className="flex-1 px-3 py-2 rounded-lg border border-emerald-500/30 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold transition-colors"
              >
                Approve &amp; Execute
              </button>
            </div>
          </div>
        </div>
      )}

      <CitationInspector
        open={citationOpen}
        onClose={() => setCitationOpen(false)}
        citation={activeCitation?.citation ?? ""}
        pageNumber={activeCitation?.pageNumber ?? 0}
        sectionHeader={activeCitation?.sectionHeader ?? null}
        filename={activeCitation?.filename ?? ""}
        content={activeCitation?.content ?? ""}
        rerankScore={activeCitation?.rerankScore ?? 0}
      />
    </div>
  );
}
