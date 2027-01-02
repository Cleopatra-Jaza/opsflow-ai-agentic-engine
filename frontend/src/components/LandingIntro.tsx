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

const TELEMETRY = [
  { label: "JWT RBAC: Verified", tone: "text-emerald-200 border-emerald-400/30 bg-emerald-500/10", delay: "0ms" },
  { label: "HITL Gate: Armed", tone: "text-pink-200 border-pink-400/30 bg-pink-500/10", delay: "140ms" },
  { label: "Latency: 1.2s", tone: "text-yellow-100 border-yellow-300/30 bg-yellow-400/10", delay: "280ms" },
  { label: "PII Shield: 100%", tone: "text-sky-200 border-sky-400/30 bg-sky-500/10", delay: "420ms" },
];

function WireframeCore({ tilt }: { tilt: { rx: number; ry: number } }) {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-0 [perspective:1200px] [transform-style:preserve-3d]"
      style={{ transform: `rotateX(${tilt.rx * 0.6}deg) rotateY(${tilt.ry * 0.8}deg) translateZ(-120px)` }}
      aria-hidden="true"
    >
      <div className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 [transform-style:preserve-3d]">
        <div className="absolute inset-0 animate-spin-3d opacity-60 [border-radius:50%]">
          <div className="absolute inset-0 rounded-full border border-emerald-400/30" />
          <div className="absolute inset-[18%] rounded-full border border-pink-400/30" />
          <div className="absolute inset-[34%] rounded-full border border-yellow-300/25" />
          <div className="absolute inset-0 rounded-full [background:radial-gradient(circle,rgba(16,185,129,0.18),transparent_65%)]" />
        </div>
        <div className="absolute inset-0 animate-orbit-reverse [border-radius:50%]">
          <div className="absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.9)]" />
          <div className="absolute left-0 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-pink-300 shadow-[0_0_14px_rgba(236,72,153,0.9)]" />
        </div>
        <div className="absolute inset-0 animate-orbit [border-radius:50%]">
          <div className="absolute left-1/2 bottom-0 h-2 w-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-yellow-200 shadow-[0_0_16px_rgba(250,204,21,0.9)]" />
          <div className="absolute right-0 top-1/2 h-1.5 w-1.5 translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-300 shadow-[0_0_14px_rgba(56,189,248,0.9)]" />
        </div>
        <div className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-br from-emerald-400/30 via-pink-400/25 to-yellow-300/25 blur-[2px] animate-pulse-glow [transform:translateZ(40px)]" />
      </div>
    </div>
  );
}

function TelemetryBadge({ item, index }: { item: (typeof TELEMETRY)[number]; index: number }) {
  return (
    <div
      className="animate-float-bob absolute whitespace-nowrap rounded-lg border px-2.5 py-1 text-[10px] font-semibold tracking-wide backdrop-blur-xl"
      style={{ animationDelay: item.delay, animationDuration: `${4.2 + (index % 3) * 0.7}s` }}
    >
      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 ${item.tone}`}>
        <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
        {item.label}
      </span>
    </div>
  );
}

export default function LandingIntro({ onEnter }: { onEnter: () => void }) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [spot, setSpot] = useState({ x: "50%", y: "30%" });
  const [signInOpen, setSignInOpen] = useState(false);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 10, ry: px * 14 });
    setSpot({ x: `${e.clientX - rect.left}px`, y: `${e.clientY - rect.top}px` });
  };
  const onPointerLeave = () => setTilt({ rx: 0, ry: 0 });

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#060911] text-emerald-50">
      {/* ambient gradient orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-24 h-[34rem] w-[34rem] rounded-full bg-emerald-500/20 blur-[120px] animate-orb" />
        <div className="absolute top-1/3 -right-32 h-[30rem] w-[30rem] rounded-full bg-pink-500/20 blur-[120px] animate-orb-delay" />
        <div className="absolute bottom-[-10rem] left-1/3 h-[26rem] w-[26rem] rounded-full bg-yellow-400/15 blur-[120px] animate-orb" />
        {/* animated 3D perspective floor grid with scanning light */}
        <div className="absolute -bottom-40 left-1/2 h-[80vh] w-[160vw] -translate-x-1/2 [perspective:400px]">
          <div className="h-full w-full [transform:rotateX(70deg)] [background-image:linear-gradient(to_right,rgba(255,255,255,0.10)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.10)_1px,transparent_1px)] [background-size:64px_64px] [mask-image:linear-gradient(to_top,black,transparent_80%)] animate-grid-scan" />
          <div className="absolute inset-0 [transform:rotateX(70deg)] [background:radial-gradient(ellipse_at_center,rgba(250,204,21,0.25),transparent_60%)] animate-spotlight" />
        </div>
        {/* floating rings */}
        <div className="absolute top-24 right-1/4 h-64 w-64 rounded-full border border-white/10 animate-ring" />
        <div className="absolute bottom-24 left-1/4 h-80 w-80 rounded-full border border-white/5 animate-ring-delay" />
        <WireframeCore tilt={tilt} />
      </div>

      <div className="relative mx-auto flex min-h-full w-full max-w-6xl flex-col items-center justify-center px-6 py-16 text-center">
        <span className="animate-fade-in-up inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-200 backdrop-blur-xl" style={{ animationDelay: "60ms" }}>
          <Sparkles className="w-3.5 h-3.5" />
          Enterprise Autonomous Governance Engine
        </span>

        <div
          className="animate-fade-in-up relative mt-10 w-full max-w-4xl [perspective:1200px]"
          style={{ animationDelay: "120ms" }}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
        >
          {/* conic glowing border wrapper */}
          <div className="conic-border rounded-[2rem] p-[1.5px]">
            <div
              className="spotlight relative overflow-hidden rounded-[calc(2rem-1.5px)] border border-white/10 bg-white/[0.03] p-8 shadow-[0_40px_120px_rgba(0,0,0,0.6),inset_0_1px_1px_rgba(255,255,255,0.10)] backdrop-blur-2xl transition-transform duration-300 ease-out"
              style={{ transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`, "--mx": spot.x, "--my": spot.y } as React.CSSProperties}
            >
              <div className="pointer-events-none absolute -inset-px rounded-[calc(2rem-1.5px)] bg-gradient-to-br from-emerald-400/10 via-pink-400/10 to-yellow-300/10 opacity-60" />
              <h1 className="relative text-3xl font-semibold leading-tight tracking-tight text-emerald-50 sm:text-5xl [animation:fadeInUp_700ms_cubic-bezier(0.22,1,0.36,1)_both]" style={{ animationDelay: "160ms" }}>
                Governed AI Operations. Zero-Trust Financial Control.
              </h1>
              <p className="relative mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-emerald-100/70 sm:text-base [animation:fadeInUp_700ms_cubic-bezier(0.22,1,0.36,1)_both]" style={{ animationDelay: "220ms" }}>
                Orchestrate policy-grounded RAG, real-time CRM execution, and cryptographic human-in-the-loop approvals with full FinOps cost telemetry.
              </p>
              <div className="relative mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row [animation:fadeInUp_700ms_cubic-bezier(0.22,1,0.36,1)_both]" style={{ animationDelay: "280ms" }}>
                <button
                  onClick={onEnter}
                  className="btn-sheen group relative inline-flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-pink-600 to-fuchsia-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/30 transition-all hover:from-pink-500 hover:to-fuchsia-500 hover:-translate-y-0.5 sm:w-auto"
                >
                  <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/40 to-transparent animate-shimmer" />
                  <span className="relative flex items-center gap-2">
                    Launch Operations Console
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </span>
                </button>
                <button
                  onClick={() => setSignInOpen(true)}
                  className="conic-border relative inline-flex w-full items-center justify-center rounded-xl p-[1.5px] sm:w-auto"
                >
                  <span className="relative flex items-center gap-2 rounded-[calc(0.75rem-1.5px)] border border-white/15 bg-[#0b221a]/90 px-6 py-3 text-sm font-semibold text-emerald-100 backdrop-blur-xl transition-all hover:bg-[#0f2a20]">
                    Enterprise Sign In
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* floating telemetry badges orbiting the hero */}
        <div className="pointer-events-none relative -mt-4 h-0 w-full">
          {TELEMETRY.map((item, index) => (
            <div key={item.label} className="absolute left-1/2" style={{ transform: `translateX(-50%) translate(${Math.sin((index / 4) * Math.PI * 2) * 220}px, ${Math.cos((index / 4) * Math.PI * 2) * 140}px)` }}>
              <TelemetryBadge item={item} index={index} />
            </div>
          ))}
        </div>

        <div className="relative mt-14 grid w-full grid-cols-1 gap-4 sm:grid-cols-3">
          {FEATURES.map((f, idx) => (
            <div
              key={f.title}
              className="spotlight group rounded-2xl border border-white/15 bg-gradient-to-br p-5 backdrop-blur-xl transition-all duration-300 hover:-translate-y-2 hover:shadow-[0_24px_60px_rgba(0,0,0,0.45)] [animation:fadeInUp_620ms_cubic-bezier(0.22,1,0.36,1)_both]"
              style={{ animationDelay: `${320 + idx * 90}ms`, "--mx": "50%", "--my": "20%" } as React.CSSProperties}
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/5 transition-transform duration-300 group-hover:scale-110">
                {f.icon}
              </div>
              <div className="mt-3 text-sm font-semibold text-emerald-50">{f.title}</div>
              <div className="mt-1 text-xs leading-relaxed text-emerald-100/60">{f.desc}</div>
            </div>
          ))}
        </div>

        <div className="relative mt-10 flex items-center gap-2 text-[11px] text-emerald-200/40 [animation:fadeInUp_620ms_cubic-bezier(0.22,1,0.36,1)_both]" style={{ animationDelay: "620ms" }}>
          <Building2 className="w-3.5 h-3.5" />
          Enterprise-grade tenant isolation · PII redaction · SOC2/GDPR evidence
        </div>
      </div>

      <LoginModal open={signInOpen} onClose={() => setSignInOpen(false)} onSuccess={onEnter} />
    </div>
  );
}