"use client";

import { Activity, CheckCircle2, Clock, Database, RotateCcw, Wifi } from "lucide-react";
import { useEffect, useState } from "react";
import { getHealth, HealthStatus, resetCrm } from "@/lib/api";

type HealthStatusVariant = "ok" | "error" | "degraded" | "unknown";

function HealthBadge({ service, status }: { service: string; status: string }) {
  const variant: HealthStatusVariant = status === "ok" ? "ok" : status === "error" ? "error" : status === "degraded" ? "degraded" : "unknown";
  const label = status === "offline" ? "offline" : status;

  const getColor = (): string => {
    switch (variant) {
      case "ok": return "bg-emerald-500/10 text-emerald-300 border-emerald-500/25";
      case "error": return "bg-rose-500/10 text-rose-300 border-rose-500/25";
      case "degraded": return "bg-amber-500/10 text-amber-300 border-amber-500/25";
      default: return "bg-slate-800 text-slate-300 border-slate-700";
    }
  };

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${getColor()}`}>
      {status === "ok" ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
      <span className="text-slate-400">{service}</span>
      <span className="font-semibold">{label}</span>
    </span>
  );
}

export default function Header() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [resetLoading, setResetLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const h = await getHealth();
      if (!cancelled) {
        setHealth(h);
        setLoading(false);
      }
    };
    void load();
    const interval = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const handleReset = async () => {
    setResetLoading(true);
    try {
      const result = await resetCrm();
      if (result.status === "offline") {
        alert("Backend is offline. Start the API to reset demo state.");
      }
    } finally {
      setResetLoading(false);
    }
  };

  if (loading && !health) {
    return (
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="flex items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
              <Activity className="w-5 h-5 text-indigo-400" />
            </div>
            <div>
              <span className="font-semibold text-slate-100 tracking-tight">OpsFlow AI</span>
              <div className="text-xs text-slate-400">Enterprise Agentic Operations</div>
            </div>
          </div>
          <span className="text-xs text-slate-400 animate-pulse">Connecting to services&hellip;</span>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
      <div className="flex items-center justify-between px-6 py-3.5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shadow-sm">
            <Activity className="w-5 h-5 text-indigo-400" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <span className="font-bold text-lg text-slate-100 tracking-tight">OpsFlow AI</span>
              <span className="text-xs font-semibold bg-indigo-500/10 text-indigo-300 px-2 py-0.5 rounded-md border border-indigo-500/20">Agentic Engine</span>
              {health?.status === "offline" && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-300">Backend offline</span>
              )}
            </div>
            <div className="text-xs text-slate-400 mt-0.5">Policy-grounded operations with human approval controls</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Database className="w-3.5 h-3.5 text-slate-500" />
            <HealthBadge service="Postgres" status={health?.postgres ?? "unknown"} />
            <Wifi className="w-3.5 h-3.5 text-slate-500 ml-1" />
            <HealthBadge service="Redis" status={health?.redis ?? "unknown"} />
          </div>
          <div className="w-px h-6 bg-slate-800 mx-1" />
          <button
            onClick={handleReset}
            disabled={resetLoading}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900/90 hover:bg-slate-800 text-slate-200 text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetLoading ? "animate-spin" : ""}`} />
            {resetLoading ? "Resetting..." : "Reset Demo State"}
          </button>
        </div>
      </div>
    </header>
  );
}
