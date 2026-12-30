"use client";

import { Activity, CheckCircle2, Clock, Database, Wifi } from "lucide-react";
import { useEffect, useState } from "react";
import { getHealth, HealthStatus, resetCrm } from "@/lib/api";

type HealthStatusVariant = "ok" | "error" | "degraded" | "unknown";

function HealthBadge({ service, status }: { service: string; status: string }) {
  const variant: HealthStatusVariant = status === "ok" ? "ok" : status === "error" ? "error" : status === "degraded" ? "degraded" : status === "offline" ? "unknown" : "unknown";
  const label = status === "offline" ? "offline" : status;

  const getColor = (): string => {
    switch (variant) {
      case "ok": return "bg-emerald-500/20 text-emerald-400 border-emerald-500/30";
      case "error": return "bg-rose-500/20 text-rose-400 border-rose-500/30";
      case "degraded": return "bg-amber-500/20 text-amber-400 border-amber-500/30";
      default: return "bg-slate-700 text-slate-400 border-slate-700/30";
    }
  };

  const getIcon = (status: string) => {
    if (status === "ok") return <CheckCircle2 className="w-3 h-3 mr-1.5" />;
    return <Clock className="w-3 h-3 mr-1.5" />;
  };

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${getColor()}`}>
      {getIcon(status)}
      {service}: {label}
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
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/80 backdrop-blur-md">
        <div className="flex items-center justify-between px-6 py-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-cyan-400" />
            <span className="font-semibold text-slate-100 tracking-tight">OpsFlow AI</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 animate-pulse">Connecting&hellip;</span>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/80 backdrop-blur-md">
      <div className="flex items-center justify-between px-6 py-3">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-cyan-400" />
            <span className="font-bold text-lg text-slate-100 tracking-tight">OpsFlow AI</span>
            <span className="text-xs font-medium bg-slate-800 text-cyan-400 px-2 py-0.5 rounded border border-cyan-400/20">Agentic Engine</span>
            {health?.status === "offline" && (
              <span className="text-[10px] font-medium px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-400">Backend offline</span>
            )}
          </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Database className="w-3 h-3" />
            <HealthBadge service="Postgres" status={health?.postgres ?? "unknown"} />
            <Wifi className="w-3 h-3" />
            <HealthBadge service="Redis" status={health?.redis ?? "unknown"} />
          </div>
          <button
            onClick={handleReset}
            disabled={resetLoading}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Clock className="w-3 h-3" />
            {resetLoading ? "Resetting&hellip;" : "Reset Demo State"}
          </button>
        </div>
      </div>
    </header>
  );
}
