"use client";

import { Activity, Building2, RotateCcw, Shield, UserCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import { getHealth, getTenantBudget, getTenantId, getUserRole, HealthStatus, resetCrm, ROLE_EVENT, setTenantBudget, setTenantId, setUserRole, TENANT_EVENT, TENANT_OPTIONS, type TenantBudgetStatus, type TenantId, type UserRole } from "@/lib/api";

function SystemHealthBadge({ health }: { health: HealthStatus | null }) {
  const backend = health?.status ?? "unknown";
  const postgres = health?.postgres ?? "unknown";
  const redis = health?.redis ?? "unknown";
  const allOk = backend === "ok" && postgres === "ok" && redis === "ok";
  const allOffline = backend === "offline" && postgres === "offline" && redis === "offline";
  const label = allOk ? "System Healthy" : allOffline ? "System Offline" : "System Degraded";
  const dot = allOk ? "bg-emerald-400" : allOffline ? "bg-rose-400" : "bg-amber-400";
  const cls = allOk
    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
    : allOffline
    ? "border-rose-500/25 bg-rose-500/10 text-rose-300"
    : "border-amber-500/25 bg-amber-500/10 text-amber-300";
  const title = `Backend: ${backend}\nPostgres: ${postgres}\nRedis: ${redis}`;

  return (
    <span
      className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${cls} whitespace-nowrap`}
      title={title}
      aria-label={`System health. ${title.replace(/\n/g, ", ")}`}
    >
      <span className={`h-2 w-2 rounded-full ${dot} ${allOk ? "shadow-[0_0_0_3px_rgba(16,185,129,0.12)]" : ""}`} />
      <span>{label}</span>
    </span>
  );
}

function RoleSwitcher({ role, onChange }: { role: UserRole; onChange: (role: UserRole) => void }) {
  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-[#0b221a]/90 p-1 shadow-sm">
      <div className="hidden md:flex items-center gap-1.5 px-2 text-xs text-emerald-200/60">
        <UserCircle2 className="w-3.5 h-3.5" />
        <span>Role</span>
      </div>
      <button
        type="button"
        onClick={() => onChange("agent")}
        className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${role === "agent" ? "bg-slate-700 text-emerald-50 border border-emerald-500/25" : "text-emerald-200/60 hover:text-emerald-50/90"}`}
        aria-pressed={role === "agent"}
        title="Can chat and trigger workflows; cannot approve sensitive actions"
      >
        Support Agent
      </button>
      <button
        type="button"
        onClick={() => onChange("admin")}
        className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${role === "admin" ? "bg-gradient-to-r from-pink-600 to-fuchsia-600 text-white border border-pink-400/50 shadow-lg shadow-pink-500/25" : "text-emerald-200/60 hover:text-emerald-50/90"}`}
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
      <header className="sticky top-0 z-40 border-b border-emerald-500/15 bg-[#06140f]/90 backdrop-blur-md">
        <div className="flex items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-pink-500/10 border border-pink-500/25 flex items-center justify-center shadow-[0_0_20px_rgba(236,72,153,0.12)]">
              <Activity className="w-5 h-5 text-pink-400 drop-shadow-[0_0_10px_rgba(236,72,153,0.45)]" />
            </div>
            <div>
              <span className="font-semibold text-emerald-50 tracking-tight">OpsFlow AI</span>
              <div className="text-xs text-emerald-200/60">Enterprise Agentic Operations</div>
            </div>
          </div>
          <span className="text-xs text-emerald-200/60 animate-pulse">Connecting to services&hellip;</span>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 border-b border-emerald-500/15 bg-[#06140f]/90 backdrop-blur-md">
      <div className="flex items-center justify-between px-6 py-3.5 gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-pink-500/10 border border-pink-500/25 flex items-center justify-center shadow-[0_0_24px_rgba(236,72,153,0.16)] shrink-0">
            <Activity className="w-5 h-5 text-pink-400 drop-shadow-[0_0_10px_rgba(236,72,153,0.45)]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-bold text-lg text-emerald-50 tracking-tight">OpsFlow AI</span>
              <span className="text-xs font-semibold bg-pink-500/10 text-pink-300 px-2 py-0.5 rounded-md border border-pink-500/30 shadow-[0_0_18px_rgba(236,72,153,0.12)]">Agentic Engine</span>
            </div>
            <div className="text-xs text-emerald-200/60 mt-0.5 truncate">Policy-grounded operations with human approval controls</div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap justify-end">
          <SystemHealthBadge health={health} />

          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-[#0b221a]/90 px-2.5 py-1.5 shadow-sm">
            <Building2 className="w-3.5 h-3.5 text-emerald-200/60" />
            <span className="hidden md:inline text-xs text-emerald-200/60">Tenant</span>
            <select
              value={tenantId}
              onChange={(e) => handleTenantChange(e.target.value as TenantId)}
              className="bg-transparent text-xs text-emerald-50/90 outline-none cursor-pointer"
              aria-label="Tenant selector"
              title="Select tenant context (sends X-Tenant-ID)"
            >
              {TENANT_OPTIONS.map((t) => (
                <option key={t.id} value={t.id} className="bg-[#0b221a] text-emerald-50/90">{t.label}</option>
              ))}
            </select>
          </div>

          <div className="hidden lg:flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-[#0b221a]/90 px-2.5 py-1.5 shadow-sm">
            <span className="text-[11px] text-emerald-200/60 whitespace-nowrap">AI Spend</span>
            <span className={`font-mono text-xs whitespace-nowrap ${budget?.exceeded ? "text-rose-300" : "text-emerald-300"}`}>
              ${Number(budget?.month_to_date_spend_usd ?? 0).toFixed(2)} / ${Number(budget?.monthly_budget_usd ?? 10).toFixed(0)}
            </span>
            <div className="h-1.5 w-14 rounded-full bg-emerald-950/60 overflow-hidden" title="Monthly tenant AI spend">
              <div
                className={`h-full rounded-full ${budget?.exceeded ? "bg-rose-400" : "bg-emerald-400"}`}
                style={{ width: `${Math.min(100, ((budget?.month_to_date_spend_usd ?? 0) / Math.max(0.0001, budget?.monthly_budget_usd ?? 10)) * 100)}%` }}
              />
            </div>
            <input
              type="number"
              min="0"
              step="0.5"
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              className="w-14 rounded border border-emerald-500/20 bg-[#06140f] px-1.5 py-1 text-[11px] text-emerald-50/90 outline-none"
              title="Monthly budget cap (USD)"
              aria-label="Monthly budget cap USD"
            />
            <button
              type="button"
              onClick={() => { void handleBudgetSave(); }}
              disabled={budgetSaving}
              className="rounded border border-pink-500/30 bg-pink-500/10 px-2 py-1 text-[11px] text-pink-200 hover:bg-pink-500/20 disabled:opacity-50"
              title="Update tenant budget cap"
            >
              {budgetSaving ? "..." : "Set"}
            </button>
          </div>

          <RoleSwitcher role={role} onChange={handleRoleChange} />

          <div className={`hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs ${role === "admin" ? "border-pink-500/35 bg-pink-500/15 text-pink-200 shadow-[0_0_12px_rgba(236,72,153,0.10)]" : "border-emerald-500/20 bg-[#0b221a] text-emerald-100/75"}`}>
            <Shield className="w-3.5 h-3.5" />
            <span>{role === "admin" ? "HITL approvals enabled" : "Read/act only (no approvals)"}</span>
          </div>

          <button
            onClick={handleReset}
            disabled={resetLoading}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-emerald-500/20 bg-[#0b221a]/90 hover:bg-emerald-950/60 text-emerald-50/90 text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetLoading ? "animate-spin" : ""}`} />
            {resetLoading ? "Resetting..." : "Reset Demo State"}
          </button>
        </div>
      </div>
    </header>
  );
}



