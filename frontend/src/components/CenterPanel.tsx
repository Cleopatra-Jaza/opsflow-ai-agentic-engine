"use client";

import { ArrowRight, Bot, Clock, Loader2, RefreshCw, Search, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { streamAgent } from "@/lib/api";
import { TracePill } from "./TracePill";

type AgentEvent =
  | { type: "trace"; node: string; detail: string; latency_ms: number }
  | { type: "approval_required"; thread_id: string; tool_name: string; tool_args: Record<string, unknown>; reason: string }
  | { type: "answer"; content: string; citations: Array<{ citation: string; page_number: number; section_header: string | null; filename: string }> }
  | { type: "metrics"; latency_ms: number; tokens: number; estimated_cost_usd: number }
  | { type: "done" }
  | { type: "error"; message: string };

interface CenterPanelProps {
  onApprovalRequired?: (threadId: string, toolName: string, toolArgs: Record<string, unknown>) => void;
  externalPrompt?: { id: number; prompt: string } | null;
  onExternalPromptConsumed?: () => void;
  onCitationClick?: (citation: { citation: string; pageNumber: number; sectionHeader: string | null; filename: string; content: string; rerankScore: number }) => void;
}

type ChatMessage = {
  role: "user" | "assistant" | "tool";
  content: string;
  citations?: Array<{ citation: string; page_number: number; section_header: string | null; filename: string }>;
  node?: string;
  latencyMs?: number;
  cost?: number;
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

export default function CenterPanel({ onApprovalRequired, externalPrompt, onExternalPromptConsumed, onCitationClick }: CenterPanelProps) {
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
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, streaming, statusText, scrollToBottom]);

  useEffect(() => {
    threadIdRef.current = threadId;
  }, [threadId]);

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
      await streamAgent(userMessage, nextThreadId, (event) => {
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
          case "answer":
            setMessages((prev) => [
              ...prev,
              {
                role: "assistant",
                content: event.content || "(No response content returned.)",
                citations: event.citations,
                node: eventsRef.current[eventsRef.current.length - 1]?.node,
                latencyMs: eventsRef.current[eventsRef.current.length - 1]?.latencyMs,
              },
            ]);
            setStatusText(null);
            break;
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
            setMessages((prev) => [
              ...prev,
              { role: "assistant", content: `Error: ${event.message}` },
            ]);
            setStatusText(null);
            break;
          case "done":
            streamingRef.current = false;
            setStreaming(false);
            setStatusText(null);
            break;
        }
      }, () => {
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
  }, [onApprovalRequired]);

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

  const traceNames = ["Hybrid RAG Search", "CRM Lookup", "Policy Verification", "HITL Safety Pause"];

  return (
    <div className="flex-1 min-w-0 flex flex-col h-full border-r border-slate-800 bg-slate-950 relative">
      <div className="px-5 py-3 border-b border-slate-800 bg-slate-900/50 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-cyan-400 animate-pulse" />
          <span className="font-semibold text-slate-100">Agent Console</span>
          <span className="ml-auto text-[10px] font-medium px-2 py-0.5 rounded border border-slate-700 bg-slate-900 text-slate-400">
            SSE Streaming
          </span>
        </div>
        <button
          onClick={() => {
            threadIdRef.current = null;
            setThreadId(null);
            setMessages([]);
            setActiveTrace(null);
            setStatusText(null);
            eventsRef.current = [];
          }}
          className="flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-400 transition-colors"
        >
          <RefreshCw className="w-3 h-3" />
          New Thread
        </button>
      </div>

      <div className="px-5 py-2 bg-slate-900/30 border-b border-slate-800 overflow-x-auto whitespace-nowrap">
        <div className="flex gap-2">
          {traceNames.map((name) => (
            <TracePill
              key={name}
              name={name}
              active={activeTrace === name || (activeTrace === "orchestrator" && name === "Policy Verification")}
            />
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4" ref={scrollRef}>
        {messages.length === 0 && !streaming && (
          <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/30 p-4 text-sm text-slate-400">
            Use the demo scenario button or ask a question to start the agent. Responses stream here with traces and citations.
          </div>
        )}

        {messages.map((msg, idx) => {
          if (msg.role === "user") {
            return (
              <div key={idx} className="flex justify-end">
                <div className="max-w-[80%] rounded-lg bg-blue-600/20 border border-blue-500/30 p-3 text-sm text-blue-100 whitespace-pre-wrap">
                  {msg.content}
                </div>
              </div>
            );
          }

          return (
            <div key={idx} className="flex gap-3">
              <Bot className="w-4 h-4 mt-1 text-cyan-400 shrink-0" />
              <div className="flex-1 rounded-lg bg-slate-900 border border-slate-800 p-3 text-sm text-slate-200 leading-relaxed">
                <div className="whitespace-pre-wrap break-words">{sanitizeAssistantText(msg.content)}</div>

                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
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
                        className="flex items-center gap-1 px-2 py-0.5 rounded border border-cyan-500/20 bg-cyan-500/5 text-cyan-300 text-[10px] font-medium hover:bg-cyan-500/10 transition-colors"
                        title="Open citation details"
                      >
                        {c.citation}
                      </button>
                    ))}
                  </div>
                )}

                {(msg.node || msg.latencyMs !== undefined || msg.cost !== undefined) && (
                  <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-500">
                    {msg.node && <span className="flex items-center gap-1"><Search className="w-2.5 h-2.5" /> {msg.node}</span>}
                    {msg.latencyMs !== undefined && <span>{msg.latencyMs}ms</span>}
                    {msg.cost !== undefined && <span>${msg.cost.toFixed(4)}</span>}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {streaming && (
          <div className="flex gap-3">
            <Bot className="w-4 h-4 mt-1 text-cyan-400 shrink-0" />
            <div className="flex-1 rounded-lg bg-slate-900/70 border border-slate-800 p-3 text-sm text-slate-300">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                <span>{statusText || "Agent thinking..."}</span>
              </div>
              {activeTrace && (
                <div className="mt-2 text-[10px] text-slate-500 flex items-center gap-1">
                  <Clock className="w-2.5 h-2.5" />
                  Active node: {activeTrace}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/80 backdrop-blur">
        <form onSubmit={handleSend} className="flex items-end gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={streaming}
            placeholder={streaming ? "Agent is working..." : "Ask about policies, CRM, refunds..."}
            className="flex-1 px-4 py-2.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 focus:ring-2 focus:ring-cyan-500/50 outline-none text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="px-4 py-2.5 rounded-lg border border-transparent bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {streaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
          </button>
        </form>
        <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-500">
          <span>Thread: {threadId ?? "new"}</span>
          {streaming && <span className="text-cyan-400">Streaming...</span>}
        </div>
      </div>
    </div>
  );
}
