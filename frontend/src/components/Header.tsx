"use client";

import { Activity, Building2, CheckCircle2, Clock, Database, RotateCcw, Shield, UserCircle2, Wifi } from "lucide-react";
import { useEffect, useState } from "react";
import { getHealth, getTenantBudget, getTenantId, getUserRole, HealthStatus, resetCrm, ROLE_EVENT, setTenantBudget, setTenantId, setUserRole, TENANT_EVENT, TENANT_OPTIONS, type TenantBudgetStatus, type TenantId, type UserRole } from "@/lib/api";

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

function RoleSwitcher({ role, onChange }: { role: UserRole; onChange: (role: UserRole) => void }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/90 p-1 shadow-sm">
      <div className="hidden md:flex items-center gap-1.5 px-2 text-xs text-slate-400">
        <UserCircle2 className="w-3.5 h-3.5" />
        <span>Role</span>
      </div>
      <button
        type="button"
        onClick={() => onChange("agent")}
        className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${role === "agent" ? "bg-slate-700 text-slate-100 border border-slate-600" : "text-slate-400 hover:text-slate-200"}`}
        aria-pressed={role === "agent"}
        title="Can chat and trigger workflows; cannot approve sensitive actions"
      >
        Support Agent
      </button>
      <button
        type="button"
        onClick={() => onChange("admin")}
        className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${role === "admin" ? "bg-indigo-500/20 text-indigo-200 border border-indigo-500/30" : "text-slate-400 hover:text-slate-200"}`}
        aria-pressed={role === "admin"}
        title="Can approve/reject HITL sensitive actions"
      >
        Finance Admin
      </button>
    </div>
  );
}

export default function Header() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [resetLoading, setResetLoading] = useState(false);
  const [role, setRole] = useState<UserRole>("admin");
  const [tenantId, setTenantIdState] = useState<TenantId>("default-org");
  const [budget, setBudget] = useState<TenantBudgetStatus | null>(null);
  const [budgetInput, setBudgetInput] = useState("10");
  const [budgetSaving, setBudgetSaving] = useState(false);

  useEffect(() => {
    setRole(getUserRole());
    setTenantIdState(getTenantId());
    const onRole = (e: Event) => {
      const detail = (e as CustomEvent<UserRole>).detail;
      if (detail === "agent" || detail === "admin") setRole(detail);
      else setRole(getUserRole());
    };
    const onTenant = (e: Event) => {
      const detail = (e as CustomEvent<TenantId>).detail;
      if (detail === "default-org" || detail === "acme-corp" || detail === "globex-inc") setTenantIdState(detail);
      else setTenantIdState(getTenantId());
    };
    window.addEventListener(ROLE_EVENT, onRole as EventListener);
    window.addEventListener(TENANT_EVENT, onTenant as EventListener);
    return () => {
      window.removeEventListener(ROLE_EVENT, onRole as EventListener);
      window.removeEventListener(TENANT_EVENT, onTenant as EventListener);
    };
  }, []);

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

  useEffect(() => {
    let cancelled = false;
    const loadBudget = async () => {
      const b = await getTenantBudget();
      if (cancelled) return;
      setBudget(b);
      if (b) setBudgetInput(String(b.monthly_budget_usd));
    };
    void loadBudget();
    const interval = setInterval(loadBudget, 5000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [tenantId]);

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

  const handleRoleChange = (next: UserRole) => {
    setUserRole(next);
    setRole(next);
  };

  const handleTenantChange = (next: TenantId) => {
    setTenantId(next);
    setTenantIdState(next);
  };

  const handleBudgetSave = async () => {
    const value = Number(budgetInput);
    if (!Number.isFinite(value) || value < 0) return;
    setBudgetSaving(true);
    try {
      const updated = await setTenantBudget(value);
      if (updated) setBudget(updated);
    } finally {
      setBudgetSaving(false);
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
      <div className="flex items-center justify-between px-6 py-3.5 gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shadow-sm shrink-0">
            <Activity className="w-5 h-5 text-indigo-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-bold text-lg text-slate-100 tracking-tight">OpsFlow AI</span>
              <span className="text-xs font-semibold bg-indigo-500/10 text-indigo-300 px-2 py-0.5 rounded-md border border-indigo-500/20">Agentic Engine</span>
              {health?.status === "offline" && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-300">Backend offline</span>
              )}
            </div>
            <div className="text-xs text-slate-400 mt-0.5 truncate">Policy-grounded operations with human approval controls</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden xl:flex items-center gap-2">
            <Database className="w-3.5 h-3.5 text-slate-500" />
            <HealthBadge service="Postgres" status={health?.postgres ?? "unknown"} />
            <Wifi className="w-3.5 h-3.5 text-slate-500 ml-1" />
            <HealthBadge service="Redis" status={health?.redis ?? "unknown"} />
          </div>
          <div className="hidden xl:block w-px h-6 bg-slate-800 mx-1" />
          <div className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 shadow-sm">
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
            <span className="hidden md:inline text-xs text-slate-400">Tenant</span>
            <select
              value={tenantId}
              onChange={(e) => handleTenantChange(e.target.value as TenantId)}
              className="bg-transparent text-xs text-slate-200 outline-none cursor-pointer"
              aria-label="Tenant selector"
              title="Select tenant context (sends X-Tenant-ID)"
            >
              {TENANT_OPTIONS.map((t) => (
                <option key={t.id} value={t.id} className="bg-slate-900 text-slate-200">{t.label}</option>
              ))}
            </select>
          </div>

          <div className="hidden lg:flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 shadow-sm min-w-[260px]">
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                <span className="truncate">Tenant AI Spend</span>
                <span className={`font-mono ${budget?.exceeded ? "text-rose-300" : "text-emerald-300"}`}>
                  ${Number(budget?.month_to_date_spend_usd ?? 0).toFixed(4)} / ${Number(budget?.monthly_budget_usd ?? 10).toFixed(2)}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${budget?.exceeded ? "bg-rose-400" : "bg-emerald-400"}`}
                  style={{ width: `${Math.min(100, ((budget?.month_to_date_spend_usd ?? 0) / Math.max(0.0001, budget?.monthly_budget_usd ?? 10)) * 100)}%` }}
                />
              </div>
            </div>
            <input
              type="number"
              min="0"
              step="0.5"
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-[11px] text-slate-200 outline-none"
              title="Monthly budget cap (USD)"
            />
            <button
              type="button"
              onClick={() => { void handleBudgetSave(); }}
              disabled={budgetSaving}
              className="rounded border border-indigo-500/30 bg-indigo-500/10 px-2 py-1 text-[11px] text-indigo-200 hover:bg-indigo-500/20 disabled:opacity-50"
              title="Update tenant budget cap"
            >
              {budgetSaving ? "..." : "Set"}
            </button>
          </div>
          <RoleSwitcher role={role} onChange={handleRoleChange} />
          <div className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs ${role === "admin" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-slate-700 bg-slate-900 text-slate-300"}`}>
            <Shield className="w-3.5 h-3.5" />
            <span>{role === "admin" ? "HITL approvals enabled" : "Read/act only (no approvals)"}</span>
          </div>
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






