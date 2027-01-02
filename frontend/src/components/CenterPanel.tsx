"use client";
import Card3D from "@/components/Card3D";
import GovernanceCore3D from "@/components/GovernanceCore3D";

import { ArrowRight, Bot, CheckCircle2, Clock, Loader2, RefreshCw, Search, ShieldAlert, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { approveAction, streamAgent } from "@/lib/api";
import type { AgentEvent } from "@/lib/api";

interface CenterPanelProps {
  onApprovalRequired?: (threadId: string, toolName: string, toolArgs: Record<string, unknown>) => void;
  externalPrompt?: { id: number; prompt: string } | null;
  onExternalPromptConsumed?: () => void;
  onCitationClick?: (citation: { citation: string; pageNumber: number; sectionHeader: string | null; filename: string; content: string; rerankScore: number }) => void;
  approvalTrigger?: { id: number; threadId: string; approved: boolean; note?: string } | null;
  onApprovalTriggerConsumed?: () => void;
}

type ChatMessage = {
  role: "user" | "assistant" | "operator";
  content: string;
  citations?: Array<{ citation: string; page_number: number; section_header: string | null; filename: string }>;
  node?: string;
  latencyMs?: number;
  cost?: number;
  tone?: "approved" | "rejected" | "info";
};

function sanitizeAssistantText(text: string): string {
  return text
    .replace(/\$\\geq\$?/g, ">=")
    .replace(/\$\\leq\$?/g, "<=")
    .replace(/\\geq/g, ">=")
    .replace(/\\leq/g, "<=")
    .replace(/\$\s*>=\s*\$/g, ">=")
    .replace(/\$\s*<=\s*\$/g, "<=");
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\[Page\s+\d+\])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(<span key={`${keyPrefix}-t-${i++}`}>{text.slice(last, m.index)}</span>);
    const token = m[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(<strong key={`${keyPrefix}-b-${i++}`} className="font-semibold text-white">{token.slice(2, -2)}</strong>);
    } else {
      parts.push(
        <span key={`${keyPrefix}-c-${i++}`} className="inline-flex items-center mx-0.5 px-1.5 py-0 rounded border border-white/[0.16] bg-white/[0.06] text-white/70 text-xs font-semibold align-baseline">
          {token}
        </span>
      );
    }
    last = m.index + token.length;
  }
  if (last < text.length) parts.push(<span key={`${keyPrefix}-t-${i++}`}>{text.slice(last)}</span>);
  return parts.length ? parts : [text];
}

function RichAssistantContent({ content }: { content: string }) {
  const lines = sanitizeAssistantText(content).replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  let key = 0;

  const flushList = () => {
    if (!list.length) return;
    blocks.push(
      <ul key={`ul-${key++}`} className="my-2 space-y-1.5 pl-1">
        {list.map((item, idx) => (
          <li key={idx} className="flex gap-2 text-white/85">
            <span className="mt-[7px] h-1.5 w-1.5 rounded-full bg-white/40 shrink-0" />
            <span className="min-w-0 flex-1">{renderInline(item, `li-${key}-${idx}`)}</span>
          </li>
        ))}
      </ul>
    );
    list = [];
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    const heading = trimmed.match(/^#{1,3}\s+(.*)$/);
    if (heading) {
      flushList();
      blocks.push(
        <div key={`h-${key++}`} className="mt-3 mb-1.5 first:mt-0 text-xs font-semibold uppercase tracking-wider text-white/80 flex items-center gap-2">
          <span className="h-px w-3 bg-white/25" />
          <span>{renderInline(heading[1] ?? "", `h-${key}`)}</span>
        </div>
      );
      continue;
    }
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      list.push(bullet[1] ?? "");
      continue;
    }
    flushList();
    blocks.push(
      <p key={`p-${key++}`} className="my-1.5 first:mt-0 last:mb-0 leading-relaxed text-white/85">
        {renderInline(line, `p-${key}`)}
      </p>
    );
  }
  flushList();
  return <div className="text-sm">{blocks}</div>;
}

const PIPELINE_STEPS = [
  { key: "Hybrid RAG Search", label: "Hybrid RAG Search" },
  { key: "CRM Lookup", label: "CRM Lookup" },
  { key: "Policy Verification", label: "Policy Verification" },
  { key: "HITL Safety Gate", label: "HITL Safety Gate" },
] as const;

function stepState(stepKey: string, activeTrace: string | null, streaming: boolean, statusText: string | null): "done" | "active" | "pending" | "paused" {
  const active = activeTrace ?? "";
  if (statusText?.toLowerCase().includes("paused") && stepKey === "HITL Safety Gate") return "paused";
  const order = PIPELINE_STEPS.map((s) => s.key);
  const activeIdx = order.findIndex((k) => active.includes(k) || (active === "orchestrator" && k === "Policy Verification") || (active.toLowerCase().includes("refund") && k === "HITL Safety Gate") || (active.toLowerCase().includes("email") && k === "HITL Safety Gate"));
  const stepIdx = order.indexOf(stepKey as any);
  if (activeIdx === -1) return streaming ? (stepIdx === 0 ? "active" : "pending") : "pending";
  if (stepIdx < activeIdx) return "done";
  if (stepIdx === activeIdx) return "active";
  return "pending";
}

export default function CenterPanel({ onApprovalRequired, externalPrompt, onExternalPromptConsumed, onCitationClick, approvalTrigger, onApprovalTriggerConsumed }: CenterPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [activeTrace, setActiveTrace] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const eventsRef = useRef<Array<{ node: string; detail: string; latencyMs: number }>>([]);
  const streamingRef = useRef(false);
  const threadIdRef = useRef<string | null>(null);

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, []);

  useEffect(() => { scrollToBottom(); }, [messages, streaming, statusText, scrollToBottom]);
  useEffect(() => { threadIdRef.current = threadId; }, [threadId]);

  const handleEvent = useCallback((event: AgentEvent) => {
    switch (event.type) {
      case "trace":
        eventsRef.current.push({ node: event.node, detail: event.detail, latencyMs: event.latency_ms });
        setActiveTrace(event.node);
        setStatusText(event.detail ? `${event.node}: ${event.detail}` : event.node);
        break;
      case "approval_required":
        streamingRef.current = false;
        setStreaming(false);
        setStatusText("Paused for human approval");
        onApprovalRequired?.(event.thread_id, event.tool_name, event.tool_args);
        break;
      case "answer": {
        const content = event.content || "(No response content returned.)";
        setMessages((prev) => {
          const next = [...prev];
          let anchor = -1;
          for (let i = next.length - 1; i >= 0; i--) {
            if (next[i].role === "user" || next[i].role === "operator") {
              anchor = i;
              break;
            }
          }
          let existing = -1;
          for (let i = next.length - 1; i > anchor; i--) {
            if (next[i].role === "assistant") {
              existing = i;
              break;
            }
          }
          if (existing >= 0 && next[next.length - 1].role === "assistant") {
            next[existing] = { ...next[existing], content, citations: event.citations };
          } else {
            next.push({
              role: "assistant",
              content,
              citations: event.citations,
              node: eventsRef.current[eventsRef.current.length - 1]?.node,
              latencyMs: eventsRef.current[eventsRef.current.length - 1]?.latencyMs,
            });
          }
          return next;
        });
        setStatusText(null);
        break;
      }
      case "token": {
        setMessages((prev) => {
          const next = [...prev];
          let anchor = -1;
          for (let i = next.length - 1; i >= 0; i--) {
            if (next[i].role === "user" || next[i].role === "operator") {
              anchor = i;
              break;
            }
          }
          let existing = -1;
          for (let i = next.length - 1; i > anchor; i--) {
            if (next[i].role === "assistant") {
              existing = i;
              break;
            }
          }
          if (existing >= 0 && next[next.length - 1].role === "assistant") {
            next[existing] = { ...next[existing], content: event.content };
          } else {
            next.push({ role: "assistant", content: event.content, citations: [], node: "agent", latencyMs: 0 });
          }
          return next;
        });
        break;
      }
      case "metrics":
        setMessages((prev) => {
          const next = [...prev];
          for (let i = next.length - 1; i >= 0; i--) {
            const m = next[i];
            if (m && m.role === "assistant") {
              next[i] = { ...m, cost: event.estimated_cost_usd, latencyMs: event.latency_ms };
              break;
            }
          }
          return next;
        });
        break;
      case "error":
        setMessages((prev) => [...prev, { role: "assistant", content: `Error: ${event.message}` }]);
        setStatusText(null);
        break;
      case "done":
        streamingRef.current = false;
        setStreaming(false);
        setStatusText(null);
        break;
    }
  }, [onApprovalRequired]);

  useEffect(() => {
    if (!approvalTrigger) return;
    const { threadId: approvalThreadId, approved, note } = approvalTrigger;
    onApprovalTriggerConsumed?.();
    if (streamingRef.current) return;

    setMessages((prev) => [...prev, { role: "operator", content: approved ? "Operator Approved Action â€” Resuming Execution" : "Operator Rejected Action â€” Execution Stopped", tone: approved ? "approved" : "rejected" }]);
    streamingRef.current = true;
    setStreaming(true);
    setActiveTrace("orchestrator");
    setStatusText(approved ? "Resuming approved action..." : "Submitting rejection...");
    eventsRef.current = [];

    void (async () => {
      try {
        const res = await approveAction(approvalThreadId, approved, note, handleEvent);
        if (res.status === "offline" || res.status === "error") {
          setMessages((prev) => [...prev, { role: "assistant", content: `Error: Approval request ${res.status}. Check backend connection.` }]);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Approval action failed.";
        setMessages((prev) => [...prev, { role: "assistant", content: `Error: ${message}` }]);
      } finally {
        streamingRef.current = false;
        setStreaming(false);
        setStatusText(null);
      }
    })();
  }, [approvalTrigger?.id, handleEvent, onApprovalTriggerConsumed]);

  const startStream = useCallback(async (rawMessage: string) => {
    const userMessage = rawMessage.trim();
    if (!userMessage || streamingRef.current) return;

    const nextThreadId = threadIdRef.current ?? crypto.randomUUID();
    if (!threadIdRef.current) {
      threadIdRef.current = nextThreadId;
      setThreadId(nextThreadId);
    }

    streamingRef.current = true;
    setStreaming(true);
    setInput("");
    setStatusText("Agent thinking...");
    eventsRef.current = [];
    setActiveTrace("orchestrator");
    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);

    try {
      await streamAgent(userMessage, nextThreadId, handleEvent, () => {
        streamingRef.current = false;
        setStreaming(false);
        setStatusText((prev) => (prev === "Agent thinking..." ? null : prev));
      });
    } catch (err) {
      streamingRef.current = false;
      setStreaming(false);
      setStatusText(null);
      const message = err instanceof Error ? err.message : "Agent stream failed.";
      setMessages((prev) => [...prev, { role: "assistant", content: `Error: ${message}` }]);
    }
  }, [handleEvent]);

  useEffect(() => {
    if (!externalPrompt || !externalPrompt.prompt.trim()) return;
    const prompt = externalPrompt.prompt;
    onExternalPromptConsumed?.();
    void startStream(prompt);
  }, [externalPrompt?.id, onExternalPromptConsumed, startStream]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await startStream(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void startStream(input);
    }
  };

  const pipeline = useMemo(() => PIPELINE_STEPS.map((s) => ({ ...s, state: stepState(s.key, activeTrace, streaming, statusText) })), [activeTrace, streaming, statusText]);

  const onHoverGlow = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };

  return (
    <div onMouseMove={onHoverGlow} className="cursor-glow lux-panel lux-noise flex-1 min-w-0 flex flex-col h-full rounded-2xl border border-white/[0.08] bg-[#0C1018]/70 backdrop-blur-xl backdrop-saturate-150 relative overflow-hidden">
      <div className="glow-layer" />
      <div className={`pointer-events-none absolute inset-0 z-0 transition-opacity duration-700 ${messages.length > 0 ? "opacity-35" : "opacity-65"}`}>
        <GovernanceCore3D isStreaming={streaming} />
      </div>
      <div className="relative z-10 px-4 py-3 obs-divider bg-white/[0.03] backdrop-blur-xl flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="relative w-9 h-9 shrink-0">
            <div className={`absolute inset-0 rounded-full blur-md transition-opacity duration-500 ${streaming ? "opacity-100 bg-white/20 animate-pulse" : "opacity-30 bg-white/10"}`} />
            <div className={`relative w-9 h-9 rounded-xl border border-white/[0.12] bg-black/20 backdrop-blur-xl flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)] ${streaming ? "shadow-[0_0_24px_rgba(255,255,255,0.12)]" : ""}`}>
              <div className={`w-2.5 h-2.5 rounded-full bg-white ${streaming ? "animate-pulse scale-110 shadow-[0_0_14px_rgba(255,255,255,0.8)]" : "opacity-50"}`} />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="font-semibold text-white tracking-tight text-sm sm:text-base">Agent Console</span>
              <span className={`text-[10px] sm:text-[11px] font-medium px-2 py-0.5 rounded-md border tracking-tight whitespace-nowrap ${streaming ? "border-amber-400/25 bg-amber-400/10 text-amber-300" : "border-white/[0.10] bg-white/[0.04] text-white/50"}`}>SSE Streaming</span>
            </div>
            <div className="mt-1 h-1.5 w-44 rounded-full bg-white/[0.06] overflow-hidden border border-white/[0.08] relative">
              <div className={`absolute inset-y-0 left-0 w-1/2 rounded-full bg-white/50 ${streaming ? "animate-[neuralWave_1.4s_ease-in-out_infinite]" : "opacity-0"}`} />
              <div className={`absolute inset-0 bg-white/[0.04] ${streaming ? "opacity-100" : "opacity-40"}`} />
            </div>
          </div>
        </div>
        <button
          onClick={() => {
            threadIdRef.current = null;
            setThreadId(null);
            setMessages([]);
            setActiveTrace(null);
            setStatusText(null);
            streamingRef.current = false;
            setStreaming(false);
            eventsRef.current = [];
          }}
          className="obs-btn-glass shrink-0 px-2.5 py-1.5 text-[11px] sm:text-xs whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          New Thread
        </button>
      </div>

      <div className="relative z-10 px-4 py-2.5 obs-divider bg-white/[0.02] overflow-x-auto overflow-y-hidden backdrop-blur-xl">
        <div className="flex items-center min-w-max">
          {pipeline.map((step, i) => {
            const isActive = step.state === "active";
            const isDone = step.state === "done";
            const isPaused = step.state === "paused";
            return (
              <div key={step.key} className="flex items-center">
                <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors duration-300 ${isPaused ? "border-amber-400/25 bg-amber-400/10 text-amber-300" : isActive ? "border-white/[0.18] bg-white/[0.08] text-white" : isDone ? "border-emerald-400/20 bg-emerald-400/5 text-emerald-300" : "border-white/[0.08] bg-white/[0.02] text-white/40"}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${isPaused ? "bg-amber-400 animate-pulse" : isActive ? "bg-white animate-pulse" : isDone ? "bg-emerald-400" : "bg-white/20"}`} />
                  <span>{step.label}</span>
                </div>
                {i < pipeline.length - 1 && (
                  <div className="w-7 h-px mx-1.5 bg-white/[0.08] relative overflow-hidden">
                    <div className={`absolute inset-y-0 left-0 bg-white/40 transition-all duration-500 ${isDone ? "w-full" : isActive ? "w-1/2 animate-pulse" : "w-0"}`} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4" ref={scrollRef}>
        {messages.length === 0 && !streaming && (
          <div className="obs-surface-subtle tilt-3d rounded-2xl border border-white/[0.10] p-6 text-sm text-white/60 animate-fade-slide-up flex flex-col items-center justify-center text-center min-h-[50vh] gap-5">
            <div className="w-14 h-14 rounded-2xl bg-white/[0.05] border border-white/[0.12] flex items-center justify-center shadow-[0_0_32px_rgba(255,255,255,0.06)]">
              <Sparkles className="w-7 h-7 text-white/70" />
            </div>
            <div>
              <div className="text-white font-semibold text-lg mb-1">Autonomous Operations Workspace</div>
              <div className="text-xs text-white/50 leading-relaxed max-w-md">Query indexed corporate policies, inspect customer accounts, or initiate governed workflows.</div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-2xl">
              {[
                { prompt: "Check Order #2002 refund eligibility", icon: "🔍", title: "Refund Eligibility", desc: "Check order status and policy rules" },
                { prompt: "Summarize SLA credit tiers", icon: "📄", title: "SLA Tiers", desc: "Policy-grounded SLA credits" },
                { prompt: "List enterprise VIP customers", icon: "👥", title: "VIP Customers", desc: "CRM lookup & order history" },
              ].map((p) => (
                <Card3D key={p.prompt} maxTilt={4}>
                <button
                  type="button"
                  onClick={() => { setInput(p.prompt); void startStream(p.prompt); }}
                  className="bg-[#0C1018]/75 backdrop-blur-xl border-white/[0.10] tilt-3d group flex flex-col items-start gap-2 rounded-xl p-4 text-left animate-card-in"
                >
                  <span className="text-2xl">{p.icon}</span>
                  <span className="text-sm font-semibold text-white/90">{p.title}</span>
                  <span className="text-[11px] text-white/50">{p.desc}</span>
                </button>
                </Card3D>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, idx) => {
          if (msg.role === "operator") {
            const tone = msg.tone ?? "info";
            const toneCls = tone === "approved"
              ? "border-emerald-400/25 bg-emerald-400/[0.06] text-emerald-300"
              : tone === "rejected"
              ? "border-rose-400/25 bg-rose-400/[0.06] text-rose-300"
              : "border-white/[0.10] bg-white/[0.04] text-white/70";
            const Icon = tone === "approved" ? CheckCircle2 : tone === "rejected" ? ShieldAlert : Clock;
            return (
              <div key={idx} className="flex justify-center">
                <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium ${toneCls}`}>
                  <Icon className="w-3.5 h-3.5" />
                  <span>{msg.content}</span>
                </div>
              </div>
            );
          }

          if (msg.role === "user") {
            const isSystem = msg.content.startsWith("System:");
            if (isSystem) {
              return (
                <div key={idx} className="flex justify-center">
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/[0.10] bg-white/[0.04] text-white/70 text-xs font-medium">
                    <Clock className="w-3.5 h-3.5 text-white/40" />
                    <span>{msg.content.replace(/^System:\s*/i, "")}</span>
                  </div>
                </div>
              );
            }
            return (
              <div key={idx} className="flex justify-end">
                <div className="animate-fade-slide-up max-w-[92%] xl:max-w-[86%] min-w-0 animate-card-in rounded-2xl rounded-br-md bg-[#0C1018]/75 border border-white/[0.10] backdrop-blur-xl px-4 py-3 text-sm leading-relaxed text-white/90 whitespace-pre-wrap break-words [overflow-wrap:anywhere] shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_8px_20px_rgba(0,0,0,0.14)] transition-colors duration-300 hover:border-white/[0.18]">
                  {msg.content}
                </div>
              </div>
            );
          }

          return (
            <div key={idx} className="flex gap-3">
              <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.12] flex items-center justify-center shrink-0 mt-0.5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)]">
                <Bot className="w-4 h-4 text-white/70" />
              </div>
              <div className="animate-fade-slide-up flex-1 min-w-0 max-w-full overflow-hidden animate-card-in rounded-2xl rounded-tl-md bg-[#0C1018]/75 border border-white/[0.10] backdrop-blur-xl px-4 py-3 shadow-[inset_0_1px_1px_rgba(255,255,255,0.14),0_8px_20px_rgba(0,0,0,0.16)] transition-colors duration-300 hover:border-white/[0.14] hover:shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_14px_28px_rgba(0,0,0,0.22)]">
                <div className="min-w-0 max-w-full break-words [overflow-wrap:anywhere]">
                  <RichAssistantContent content={msg.content} />
                </div>

                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 pt-2.5 border-t border-white/10 animate-fade-slide-up">
                    {msg.citations.map((c, i) => (
                      <button
                        key={`${c.citation}-${i}`}
                        type="button"
                        onClick={() => onCitationClick?.({
                          citation: c.citation,
                          pageNumber: c.page_number,
                          sectionHeader: c.section_header ?? null,
                          filename: c.filename,
                          content: `Citation: ${c.citation}\nSection: ${c.section_header ?? "N/A"}\nFile: ${c.filename}`,
                          rerankScore: 0,
                        })}
                        className="obs-btn-glass tilt-3d inline-flex max-w-full items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold hover:bg-white/[0.12] hover:border-white/[0.22] transition-colors duration-300 break-all"
                        title="Open citation details"
                      >
                        <span className="w-1 h-1 rounded-full bg-white/50" />
                        {c.citation}
                      </button>
                    ))}
                  </div>
                )}

                {(msg.node || msg.latencyMs !== undefined || msg.cost !== undefined) && (
                  <div className="mt-2.5 flex items-center gap-3 text-xs text-white/40">
                    {msg.node && <span className="flex items-center gap-1"><Search className="w-3 h-3 text-white/40" /> {msg.node}</span>}
                    {msg.latencyMs !== undefined && <span className="text-white/50">{(msg.latencyMs / 1000).toFixed(2)}s</span>}
                    {msg.cost !== undefined && <span className="text-white/50">${msg.cost.toFixed(4)}</span>}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {streaming && (
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.12] flex items-center justify-center shrink-0 mt-0.5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)]">
              <Bot className="w-4 h-4 text-white/70" />
            </div>
            <div className="animate-fade-slide-up flex-1 min-w-0 rounded-2xl rounded-tl-md bg-white/[0.04] border border-white/[0.08] backdrop-blur-xl px-4 py-3 text-sm text-white/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.14),0_8px_20px_rgba(0,0,0,0.16)] break-words [overflow-wrap:anywhere]">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-white/50" />
                <span>{statusText || "Agent thinking..."}</span>
              </div>
              {activeTrace && (
                <div className="mt-2 text-xs text-white/40 flex items-center gap-1.5">
                  <Clock className="w-3 h-3" />
                  Active stage: {activeTrace}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="relative z-10 px-4 py-3 obs-divider bg-white/[0.03] backdrop-blur-xl">
        <form onSubmit={handleSend} className="flex items-end gap-2 min-w-0">
          <div className="flex-1 min-w-0 rounded-xl bg-[#0C1018]/75 backdrop-blur-xl border border-white/[0.10] focus-within:border-white/[0.25] transition-colors duration-300">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={streaming}
              placeholder={streaming ? "Agent is working..." : "Ask about policies, CRM, refunds..."}
              className="w-full px-4 py-3 min-h-[52px] bg-transparent text-white placeholder:text-white/35 outline-none text-sm transition-colors duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
            />
          </div>
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="bg-white text-zinc-950 hover:bg-zinc-200 font-medium border border-white/20 shadow-none px-4 py-3 min-h-[52px] rounded-xl disabled:cursor-not-allowed"
            title={streaming ? "Agent is working" : "Send message"}
          >
            {streaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
          </button>
        </form>
        <div className="mt-2 flex items-center gap-2 text-xs text-white/35">
          <span className="font-mono">thread: {threadId ?? "new"}</span>
          {streaming && <span className="text-amber-300">streaming</span>}
        </div>
      </div>
    </div>
  );
}



