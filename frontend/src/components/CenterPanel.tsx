"use client";

import { ArrowRight, Bot, CheckCircle2, Clock, FileText, RefreshCw, Search, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { streamAgent } from "@/lib/api";
import { CitationInspector } from "./CitationInspector";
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
}

export default function CenterPanel({ onApprovalRequired }: CenterPanelProps) {
  const [messages, setMessages] = useState<Array<{ role: "user" | "assistant" | "tool"; content: string; citations?: any[]; node?: string; latencyMs?: number; cost?: number }>>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [activeTrace, setActiveTrace] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const eventsRef = useRef<Array<{ node: string; detail: string; latencyMs: number }>>([]);

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || streaming) return;

    const userMessage = input.trim();
    setInput("");
    setStreaming(true);
    eventsRef.current = [];
    setActiveTrace(null);

    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);

    try {
      await streamAgent(userMessage, threadId ?? undefined, (event) => {
        switch (event.type) {
          case "trace":
            eventsRef.current.push({ node: event.node, detail: event.detail, latencyMs: event.latency_ms });
            setActiveTrace(event.node);
            break;
          case "approval_required":
            setStreaming(false);
            onApprovalRequired?.(event.thread_id, event.tool_name, event.tool_args);
            break;
          case "answer":
            setMessages((prev) => [
              ...prev,
              {
                role: "assistant" as const,
                content: event.content,
                citations: event.citations,
                node: activeTrace ?? undefined,
                latencyMs: eventsRef.current[eventsRef.current.length - 1]?.latencyMs,
              },
            ]);
            break;
          case "metrics":
            setMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last && last.role === "assistant") {
                next[next.length - 1] = { ...last, cost: event.estimated_cost_usd, latencyMs: event.latency_ms };
              }
              return next;
            });
            break;
          case "done":
            setStreaming(false);
            break;
          case "error":
            setStreaming(false);
            setMessages((prev) => [
              ...prev,
              { role: "assistant" as const, content: `⚠️ ${event.message}` },
            ]);
            break;
        }
      });
    } catch {
      setStreaming(false);
      alert("Agent stream failed. Is the backend running?");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend(e as unknown as React.FormEvent);
    }
  };

  const traceNames = ["Hybrid RAG Search", "CRM Lookup", "Policy Verification", "HITL Safety Pause"];

  return (
    <div className="flex flex-col h-full border-r border-slate-800 bg-slate-950 relative">
      {/* Header */}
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
            setThreadId(null);
            setMessages([]);
            eventsRef.current = [];
          }}
          className="flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-400 transition-colors"
        >
          <RefreshCw className="w-3 h-3" />
          New Thread
        </button>
      </div>

      {/* Trace pills */}
      <div className="px-5 py-2 bg-slate-900/30 border-b border-slate-800 overflow-x-auto whitespace-nowrap">
        <div className="flex gap-2">
          {traceNames.map((name) => (
            <span key={name} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium border ${activeTrace === name ? "bg-cyan-500/10 text-cyan-400 border-cyan-500/30" : "bg-slate-900 text-slate-500 border-slate-700/30"}`}>
              <Clock className="w-2.5 h-2.5" />
              {name}
            </span>
          ))}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4" ref={scrollRef}>
        {messages.map((msg, idx) => {
          if (msg.role === "user") {
            return (
              <div key={idx} className="flex justify-end">
                <div className="max-w-[80%] rounded-lg bg-blue-600/20 border border-blue-500/30 p-3 text-sm text-blue-100">
                  {msg.content}
                </div>
              </div>
            );
          }

          return (
            <div key={idx} className="flex gap-3">
              <Bot className="w-4 h-4 mt-1 text-cyan-400 shrink-0" />
              <div className="flex-1 rounded-lg bg-slate-900 border border-slate-800 p-3 text-sm text-slate-200 leading-relaxed">
                <div className="prose prose-sm max-w-none text-slate-200">
                  {msg.content.replace(/\[Page (\d+)\]/g, `<span class="text-cyan-400 font-bold cursor-pointer hover:underline">[Page $1]</span>`)}
                </div>

                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.citations.map((c, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          // Citation inspector handled by parent state via events
                        }}
                        className="flex items-center gap-1 px-2 py-0.5 rounded border border-cyan-500/20 bg-cyan-500/5 text-cyan-300 text-[10px] font-medium hover:bg-cyan-500/10 transition-colors"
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
      </div>

      {/* Input */}
      <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/80 backdrop-blur">
        <form onSubmit={handleSend} className="flex items-end gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={streaming}
            placeholder={streaming ? "Streaming&hellip;" : "Ask about policies, CRM, refunds&hellip;"}
            className="flex-1 px-4 py-2.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 focus:ring-2 focus:ring-cyan-500/50 outline-none text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="px-4 py-2.5 rounded-lg border border-transparent bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {streaming ? <ArrowRight className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
          </button>
        </form>
        <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-500">
          <span>Thread: {threadId ?? "new"}</span>
        </div>
      </div>
    </div>
  );
}
