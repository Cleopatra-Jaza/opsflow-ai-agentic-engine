"use client";

import { useCallback, useEffect, useState } from "react";
import Header from "@/components/Header";
import AnalyticsDashboard from "@/components/AnalyticsDashboard";
import GovernanceCore3D from "@/components/GovernanceCore3D";
import LandingIntro from "@/components/LandingIntro";
import LeftPanel from "@/components/LeftPanel";
import CenterPanel from "@/components/CenterPanel";
import RightPanel from "@/components/RightPanel";
import { CitationInspector } from "@/components/CitationInspector";
import { getUserRole, ROLE_EVENT, type UserRole } from "@/lib/api";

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
  const [role, setRole] = useState<UserRole>("admin");
  const [view, setView] = useState<"console" | "dashboard">("console");
  const [showLanding, setShowLanding] = useState(true);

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

  const canApprove = role === "admin";

  return (
    <div className="flex flex-col h-full bg-transparent">
      {showLanding ? (
        <LandingIntro onEnter={() => setShowLanding(false)} />
      ) : (
      <>
      <Header view={view} onViewChange={setView} onBackToLanding={() => setShowLanding(true)} />

      {view === "dashboard" ? (
        <main className="relative flex-1 min-h-0 overflow-hidden p-3 pt-0">
          <div className="pointer-events-none absolute inset-0 z-0 opacity-25">
            <GovernanceCore3D />
          </div>
          <div className="relative z-10 h-full">
            <AnalyticsDashboard />
          </div>
        </main>
      ) : (
      <main className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)_320px] xl:grid-cols-[310px_minmax(0,1.4fr)_340px] gap-3 p-3 pt-0 perspective-1000">
        <div className="min-w-0 min-h-0 overflow-hidden">
          <LeftPanel onSendMessage={handleSendMessage} onLoadDemo={() => {}} />
        </div>
        <div className="min-w-0 min-h-0 overflow-hidden">
          <CenterPanel
            onApprovalRequired={handleApprovalRequired}
            externalPrompt={demoPrompt}
            onExternalPromptConsumed={() => setDemoPrompt(null)}
            onCitationClick={handleViewCitation}
            approvalTrigger={approvalTrigger}
            onApprovalTriggerConsumed={() => setApprovalTrigger(null)}
          />
        </div>
        <div className="min-w-0 min-h-0 overflow-hidden">
          <RightPanel onApprovalAction={queueApproval} />
        </div>
      </main>
      )}


      {pendingApproval && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#050b0a]/55 backdrop-blur-md" onClick={() => setPendingApproval(null)} />
          <div className="relative w-full max-w-md obs-surface glass-card border border-white/[0.10] rounded-2xl shadow-2xl ring-1 ring-white/[0.05] animate-fade-slide-up">
            <div className="p-4 border-b border-white/[0.08]">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-white">Human Approval Required</h3>
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold border border-amber-400/25 bg-amber-400/10 text-amber-300">HIGH RISK</span>
              </div>
              <p className="text-xs text-white/45 mt-1 font-mono">{pendingApproval.toolName}</p>
            </div>
            <div className="p-4 space-y-3">
              <div className="text-xs text-white/60">
                Sensitive action paused by HITL safety gate. Review parameters before execution.
              </div>
              {!canApprove && (
                <div className="rounded-md border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-xs text-amber-200/90 backdrop-blur-xl">
                  Support Agent role cannot approve or reject sensitive actions. Switch to Finance Admin in the top navbar.
                </div>
              )}
              <div className="rounded-lg border border-white/[0.10] bg-white/[0.04] backdrop-blur-xl p-3 space-y-1.5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]">
                {Object.entries(pendingApproval.toolArgs).map(([k, v]) => (
                  <div key={k} className="flex items-start gap-2 text-xs">
                    <span className="text-white/50 min-w-[90px] shrink-0">{k}</span>
                    <span className="text-white/85 font-mono break-all">{typeof v === "string" ? v : JSON.stringify(v)}</span>
                  </div>
                ))}
                {Object.keys(pendingApproval.toolArgs).length === 0 && <div className="text-xs text-white/60">No parameters.</div>}
              </div>
            </div>
            <div className="px-4 py-3 border-t border-white/[0.08] flex gap-2">
              <button
                onClick={() => { queueApproval(pendingApproval.threadId, false, "Rejected via dashboard modal"); }}
                disabled={!canApprove}
                title={!canApprove ? "Finance Admin role required to reject" : "Reject this action"}
                className="obs-btn-glass flex-1 px-3 py-2 rounded-lg text-xs font-semibold text-rose-300 border-rose-400/20 hover:bg-rose-400/10 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Reject
              </button>
              <button
                onClick={() => { queueApproval(pendingApproval.threadId, true, "Approved via dashboard modal"); }}
                disabled={!canApprove}
                title={!canApprove ? "Finance Admin role required to approve" : "Approve and execute this action"}
                className="obs-btn-primary flex-1 px-3 py-2 rounded-lg text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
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
      </>
      )}
    </div>
  );
}



