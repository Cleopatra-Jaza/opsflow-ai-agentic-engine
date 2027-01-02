"use client";

import { Check, LockKeyhole, Search, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import LoginModal from "@/components/LoginModal";

type PipelineStep = {
  title: string;
  detail: string;
};

const PIPELINE: PipelineStep[] = [
  {
    title: "Hybrid RAG Policy Check",
    detail: "Matched Refund Policy §4.2 (0.94 confidence)",
  },
  {
    title: "Pre-LLM PII Sanitization",
    detail: "Masked customer email & order metadata",
  },
  {
    title: "Zero-Trust HITL Gate",
    detail: "Paused > $500 threshold · Awaiting Finance Admin JWT",
  },
  {
    title: "Cryptographic Audit Commit",
    detail: "Logged to PostgreSQL · Budget $0.01 / $10.00",
  },
];

const ARCHITECTURE = [
  {
    icon: <Search className="w-4 h-4" />,
    title: "Hybrid Policy Retrieval",
    desc: "pgvector + BM25 + cross-encoder reranking",
  },
  {
    icon: <ShieldCheck className="w-4 h-4" />,
    title: "Role-Based HITL Approvals",
    desc: "Finance Admin JWT required before execution",
  },
  {
    icon: <LockKeyhole className="w-4 h-4" />,
    title: "FinOps & Audit Compliance",
    desc: "Per-tenant budget circuit breakers & audit logs",
  },
];

export default function LandingIntro({ onEnter }: { onEnter: () => void }) {
  const [step, setStep] = useState(0);
  const [signInOpen, setSignInOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setStep((s) => (s + 1) % PIPELINE.length), 2500);
    return () => window.clearInterval(id);
  }, []);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    const rx = Math.max(-4, Math.min(4, py * -8));
    const ry = Math.max(-4, Math.min(4, px * 8));
    el.style.transform = `perspective(1200px) rotateX(${rx}deg) rotateY(${ry}deg)`;
    el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--my", `${e.clientY - rect.top}px`);
  };

  const onPointerLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.transform = "perspective(1200px) rotateX(0deg) rotateY(0deg)";
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#06080D] text-white">
      {/* single restrained ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 45% at 50% 0%, rgba(236, 72, 153, 0.08), transparent 70%)",
        }}
      />

      <div className="relative mx-auto flex min-h-screen w-full max-w-5xl flex-col items-center px-6 py-16 text-center sm:py-20">
        <p
          className="landing-enter inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] font-medium uppercase tracking-[0.2em] text-white/50 backdrop-blur-xl"
          style={{ animationDelay: "0ms" }}
        >
          <Sparkles className="h-3.5 w-3.5 text-white/70" />
          Enterprise AI Operations
        </p>

        <h1
          className="landing-enter mt-6 max-w-3xl bg-gradient-to-b from-white to-white/60 bg-clip-text text-4xl font-semibold tracking-tight text-transparent sm:text-5xl lg:text-6xl"
          style={{ animationDelay: "80ms" }}
        >
          Governed AI operations. Zero-trust execution.
        </h1>

        <p
          className="landing-enter mt-5 max-w-2xl text-sm leading-relaxed text-white/50 sm:text-base"
          style={{ animationDelay: "160ms" }}
        >
          Orchestrate policy-grounded retrieval, PII-safe tool execution, and cryptographic human-in-the-loop approvals with full FinOps telemetry — one auditable workflow.
        </p>

        <div
          className="landing-enter mt-8 flex w-full flex-col items-center justify-center gap-3 sm:flex-row"
          style={{ animationDelay: "240ms" }}
        >
          <button
            type="button"
            onClick={onEnter}
            className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-[#06080D] transition-all duration-300 hover:-translate-y-0.5 hover:bg-white/90 active:translate-y-0 sm:w-auto"
          >
            Launch Operations Console
            <span className="transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden="true">
              →
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSignInOpen(true)}
            className="inline-flex w-full items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] px-6 py-3 text-sm font-semibold text-white/70 backdrop-blur-xl transition-all duration-300 hover:-translate-y-0.5 hover:border-white/20 hover:bg-white/[0.06] hover:text-white active:translate-y-0 sm:w-auto"
          >
            Enterprise Sign In
          </button>
        </div>

        <div
          ref={cardRef}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          className="landing-enter group relative mt-14 w-full max-w-3xl rounded-2xl border border-white/10 bg-[#0C1018]/80 p-6 text-left shadow-[0_30px_80px_rgba(0,0,0,0.45)] backdrop-blur-xl transition-transform duration-300 ease-out will-change-transform sm:p-7"
          style={{ animationDelay: "320ms" }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-2xl opacity-0 transition-opacity duration-300 group-hover:opacity-100"
            style={{
              background:
                "radial-gradient(320px circle at var(--mx, 50%) var(--my, 30%), rgba(255,255,255,0.06), transparent 65%)",
            }}
          />

          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full rounded-full bg-white/40 animate-ping" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white/70" />
              </span>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60">
                Live Governance Pipeline
              </h2>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/30">
              Demo session
            </span>
          </div>

          <ol className="relative mt-5 space-y-1">
            {PIPELINE.map((stepItem, index) => {
              const state = index < step ? "done" : index === step ? "active" : "queued";
              return (
                <li
                  key={stepItem.title}
                  className={`relative flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors duration-500 ${
                    state === "active"
                      ? "bg-white/[0.04] ring-1 ring-white/[0.06]"
                      : state === "done"
                        ? "bg-transparent"
                        : "bg-transparent opacity-60"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-mono tabular-nums transition-colors duration-300 ${
                      state === "done"
                        ? "border-white/25 text-white/70"
                        : state === "active"
                          ? "border-white/40 text-white"
                          : "border-white/10 text-white/25"
                    }`}
                  >
                    {state === "done" ? <Check className="h-3 w-3" /> : String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-medium transition-colors duration-300 ${
                        state === "queued" ? "text-white/35" : "text-white/90"
                      }`}
                    >
                      {stepItem.title}
                    </div>
                    <div
                      className={`mt-0.5 truncate text-xs transition-colors duration-300 ${
                        state === "queued" ? "text-white/20" : "text-white/45"
                      }`}
                    >
                      {stepItem.detail}
                    </div>
                  </div>
                  <span className="ml-auto shrink-0 pt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-white/25">
                    {state === "done" ? "complete" : state === "active" ? "running" : "queued"}
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="relative mt-4 h-px w-full overflow-hidden bg-white/5">
            <div
              className="h-full bg-white/50 transition-all duration-[2500ms] ease-linear"
              style={{ width: `${((step + 1) / PIPELINE.length) * 100}%` }}
            />
          </div>
        </div>

        <div className="landing-enter mt-10 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-3" style={{ animationDelay: "400ms" }}>
          {ARCHITECTURE.map((item) => (
            <div
              key={item.title}
              className="group rounded-xl border border-white/10 bg-[#0C1018]/60 p-4 backdrop-blur-xl transition-all duration-300 hover:border-white/20 hover:bg-[#0C1018]/80 hover:shadow-[0_0_0_1px_rgba(255,255,255,0.06)]"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-white/60 transition-colors duration-300 group-hover:text-white/80">
                {item.icon}
              </div>
              <div className="mt-3 text-sm font-medium text-white/80">{item.title}</div>
              <div className="mt-1 text-xs leading-relaxed text-white/40">{item.desc}</div>
            </div>
          ))}
        </div>

        <p className="landing-enter mt-8 text-[11px] tracking-wide text-white/25" style={{ animationDelay: "480ms" }}>
          Self-hosted · Multi-tenant · Audit-ready
        </p>
      </div>

      <LoginModal open={signInOpen} onClose={() => setSignInOpen(false)} onSuccess={onEnter} />
    </div>
  );
}