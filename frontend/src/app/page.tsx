"use client";

import { useCallback, useState } from "react";
import Header from "@/components/Header";
import LeftPanel from "@/components/LeftPanel";
import CenterPanel from "@/components/CenterPanel";
import RightPanel from "@/components/RightPanel";
import { CitationInspector } from "@/components/CitationInspector";
import { approveAction } from "@/lib/api";

type PendingApproval = {
  threadId: string;
  toolName: string;
  toolArgs: Record<string, unknown>;
} | null;

type DemoPromptTrigger = { id: number; prompt: string } | null;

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
  const [approvalBusy, setApprovalBusy] = useState(false);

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

  const handleResolveApproval = useCallback(async (approved: boolean) => {
    if (!pendingApproval) return;
    setApprovalBusy(true);
    try {
      await approveAction(pendingApproval.threadId, approved, approved ? "Approved via dashboard modal" : "Rejected via dashboard modal");
      setPendingApproval(null);
    } catch {
      alert(approved ? "Approval failed. Check backend." : "Rejection failed. Check backend.");
    } finally {
      setApprovalBusy(false);
    }
  }, [pendingApproval]);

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
        />
        <RightPanel />
      </main>

      {pendingApproval && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setPendingApproval(null)} />
          <div className="relative w-full max-w-md bg-slate-900 border border-rose-500/30 rounded-lg shadow-2xl">
            <div className="p-4 border-b border-slate-800">
              <h3 className="font-semibold text-rose-400">Human Approval Required</h3>
              <p className="text-xs text-slate-400 mt-1">{pendingApproval.toolName}</p>
            </div>
            <div className="p-4">
              <div className="text-[10px] font-mono text-slate-500 mb-2 break-all">
                {JSON.stringify(pendingApproval.toolArgs, null, 2)}
              </div>
              <div className="text-xs text-slate-400 mb-3">
                High-stakes action paused by HITL safety gate. Approve to execute or reject to cancel.
              </div>
            </div>
            <div className="px-4 py-3 border-t border-slate-800 flex gap-2">
              <button
                onClick={() => { void handleResolveApproval(false); }}
                disabled={approvalBusy}
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors disabled:opacity-50"
              >
                {approvalBusy ? "Working..." : "Reject"}
              </button>
              <button
                onClick={() => { void handleResolveApproval(true); }}
                disabled={approvalBusy}
                className="flex-1 px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-medium transition-colors disabled:opacity-50"
              >
                {approvalBusy ? "Working..." : "Approve & Execute"}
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
