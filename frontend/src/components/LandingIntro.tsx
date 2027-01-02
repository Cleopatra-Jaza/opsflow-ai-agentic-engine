"use client";

import { ArrowRight, BarChart3, Building2, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { useState } from "react";
import LoginModal from "@/components/LoginModal";

type Feature = { icon: React.ReactNode; title: string; desc: string; accent: string };

const FEATURES: Feature[] = [
  {
    icon: <BarChart3 className="w-5 h-5" />,
    title: "Hybrid Policy Intelligence",
    desc: "pgvector + BM25 + Cross-Encoder citations",
    accent: "from-emerald-400/30 to-teal-500/10 border-emerald-400/25 text-emerald-200",
  },
  {
    icon: <ShieldCheck className="w-5 h-5" />,
    title: "Zero-Trust HITL Gateways",
    desc: "Role-based JWT approvals for high-risk actions",
    accent: "from-pink-400/30 to-fuchsia-500/10 border-pink-400/25 text-pink-200",
  },
  {
    icon: <Zap className="w-5 h-5" />,
    title: "Real-Time FinOps & Audit",
    desc: "Per-tenant spend circuit breakers & compliance PDFs",
    accent: "from-yellow-300/30 to-amber-500/10 border-yellow-300/25 text-yellow-100",
  },
];

export default function LandingIntro({ onEnter }: { onEnter: () => void }) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [signInOpen, setSignInOpen] = useState(false);

  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 10, ry: px * 14 });
  };
  const onMouseLeave = () => setTilt({ rx: 0, ry: 0 });

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#060911] text-emerald-50">
      {/* ambient gradient orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-24 h-[34rem] w-[34rem] rounded-full bg-emerald-500/20 blur-[120px] animate-orb" />
        <div className="absolute top-1/3 -right-32 h-[30rem] w-[30rem] rounded-full bg-pink-500/20 blur-[120px] animate-orb-delay" />
        <div className="absolute bottom-[-10rem] left-1/3 h-[26rem] w-[26rem] rounded-full bg-yellow-400/15 blur-[120px] animate-orb" />
        {/* grid lines */}
        <div className="absolute inset-0 opacity-[0.15] [background-image:linear-gradient(to_right,rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
        {/* floating rings */}
        <div className="absolute top-24 right-1/4 h-64 w-64 rounded-full border border-white/10 animate-ring" />
        <div className="absolute bottom-24 left-1/4 h-80 w-80 rounded-full border border-white/5 animate-ring-delay" />
      </div>

      <div className="relative mx-auto flex min-h-full w-full max-w-6xl flex-col items-center justify-center px-6 py-16 text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-200 backdrop-blur-xl">
          <Sparkles className="w-3.5 h-3.5" />
          Enterprise Autonomous Governance Engine
        </span>

        <div
          className="mt-8 w-full [perspective:1200px]"
          onMouseMove={onMouseMove}
          onMouseLeave={onMouseLeave}
          style={{ transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)` }}
        >
          <div className="relative mx-auto max-w-3xl rounded-3xl border border-white/10 bg-white/[0.03] p-8 shadow-[0_40px_120px_rgba(0,0,0,0.6),inset_0_1px_1px_rgba(255,255,255,0.10)] backdrop-blur-2xl transition-transform duration-300 ease-out">
            <div className="pointer-events-none absolute -inset-px rounded-3xl bg-gradient-to-br from-emerald-400/10 via-pink-400/10 to-yellow-300/10 opacity-60" />
            <h1 className="relative text-3xl font-semibold leading-tight tracking-tight text-emerald-50 sm:text-5xl">
              Governed AI Operations. Zero-Trust Financial Control.
            </h1>
            <p className="relative mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-emerald-100/70 sm:text-base">
              Orchestrate policy-grounded RAG, real-time CRM execution, and cryptographic human-in-the-loop approvals with full FinOps cost telemetry.
            </p>
            <div className="relative mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <button
                onClick={onEnter}
                className="btn-sheen group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-fuchsia-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/30 transition-all hover:from-pink-500 hover:to-fuchsia-500 hover:-translate-y-0.5 sm:w-auto"
              >
                Launch Operations Console
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </button>
              <button
                onClick={() => setSignInOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-6 py-3 text-sm font-semibold text-emerald-100 backdrop-blur-xl transition-all hover:bg-white/[0.1] sm:w-auto"
              >
                Enterprise Sign In
              </button>
            </div>
          </div>
        </div>

        <div className="mt-12 grid w-full grid-cols-1 gap-4 sm:grid-cols-3">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className={`group rounded-2xl border bg-gradient-to-br p-5 backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_20px_50px_rgba(0,0,0,0.4)] ${f.accent}`}
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/5">
                {f.icon}
              </div>
              <div className="mt-3 text-sm font-semibold text-emerald-50">{f.title}</div>
              <div className="mt-1 text-xs leading-relaxed text-emerald-100/60">{f.desc}</div>
            </div>
          ))}
        </div>

        <div className="mt-10 flex items-center gap-2 text-[11px] text-emerald-200/40">
          <Building2 className="w-3.5 h-3.5" />
          Enterprise-grade tenant isolation · PII redaction · SOC2/GDPR evidence
        </div>
      </div>

      <LoginModal open={signInOpen} onClose={() => setSignInOpen(false)} onSuccess={onEnter} />
    </div>
  );
}