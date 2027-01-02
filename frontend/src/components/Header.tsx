"use client";

import { Activity, Building2, Command, Lock, RotateCcw, Shield, UserCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import CommandPalette from "@/components/CommandPalette";
import LoginModal from "@/components/LoginModal";
import { ensureAuth, exportAuditCsv, getHealth, getTenantBudget, getTenantId, getUserEmail, getUserRole, HealthStatus, resetCrm, ROLE_EVENT, setTenantBudget, setTenantId, setUserRole, TENANT_EVENT, TENANT_OPTIONS, AUTH_EVENT, type TenantBudgetStatus, type TenantId, type UserRole } from "@/lib/api";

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
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border backdrop-blur-xl backdrop-saturate-150 whitespace-nowrap shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)] ${allOk ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2),0_0_18px_rgba(16,185,129,0.18)]" : allOffline ? "border-rose-400/30 bg-rose-500/12 text-rose-200" : "border-amber-400/30 bg-amber-500/12 text-amber-200"}`}
      title={title}
      aria-label={`System health. ${title.replace(/\n/g, ", ")}`}
    >
      <span className={`h-2 w-2 rounded-full ${dot} ${allOk ? "shadow-[0_0_10px_rgba(16,185,129,0.9)]" : ""}`} />
      <span className="tracking-tight">{label}</span>
    </span>
  );
}

function RoleSwitcher({ role, onChange }: { role: UserRole; onChange: (role: UserRole) => void }) {
  return (
    <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] backdrop-blur-xl backdrop-saturate-150 p-1 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_8px_20px_rgba(0,0,0,0.18)]">
      <div className="hidden md:flex items-center gap-1.5 px-2 text-[11px] text-emerald-200/60 uppercase tracking-[0.08em]">
        <UserCircle2 className="w-3.5 h-3.5" />
        <span>Role</span>
      </div>
      <button
        type="button"
        onClick={() => onChange("agent")}
        className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-all duration-300 ${role === "agent" ? "bg-white/10 text-emerald-50 border border-white/15 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)]" : "text-emerald-200/60 hover:text-emerald-50/90 hover:bg-white/[0.04]"}`}
        aria-pressed={role === "agent"}
        title="Can chat and trigger workflows; cannot approve sensitive actions"
      >
        Support Agent
      </button>
      <button
        type="button"
        onClick={() => onChange("admin")}
        className={`btn-sheen px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all duration-300 ${role === "admin" ? "bg-gradient-to-r from-pink-600 to-fuchsia-600 text-white border border-pink-400/50 shadow-lg shadow-pink-500/30" : "text-emerald-200/60 hover:text-emerald-50/90 hover:bg-white/[0.04]"}`}
        aria-pressed={role === "admin"}
        title="Can approve/reject HITL sensitive actions"
      >
        Finance Admin
      </button>
    </div>
  );
}

function ViewSwitcher({ view, onChange }: { view: "console" | "dashboard"; onChange: (v: "console" | "dashboard") => void }) {
  return (
    <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.05] p-1 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]" role="tablist" aria-label="Workspace view">
      <button
        type="button"
        role="tab"
        aria-selected={view === "console"}
        onClick={() => onChange("console")}
        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-300 ${view === "console" ? "bg-gradient-to-r from-emerald-600/90 to-teal-600/90 text-white shadow-[0_0_16px_rgba(16,185,129,0.35)]" : "text-emerald-200/60 hover:text-emerald-50 hover:bg-white/[0.06]"}`}
      >
        Agent Console
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={view === "dashboard"}
        onClick={() => onChange("dashboard")}
        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-300 ${view === "dashboard" ? "bg-gradient-to-r from-pink-600/90 to-fuchsia-600/90 text-white shadow-[0_0_16px_rgba(236,72,153,0.35)]" : "text-emerald-200/60 hover:text-emerald-50 hover:bg-white/[0.06]"}`}
      >
        Executive Dashboard
      </button>
    </div>
  );
}

export default function Header({ view = "console", onViewChange, onBackToLanding }: { view?: "console" | "dashboard"; onViewChange?: (v: "console" | "dashboard") => void; onBackToLanding?: () => void }) {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [resetLoading, setResetLoading] = useState(false);
  const [role, setRole] = useState<UserRole>("admin");
  const [tenantId, setTenantIdState] = useState<TenantId>("default-org");
  const [budget, setBudget] = useState<TenantBudgetStatus | null>(null);
  const [budgetInput, setBudgetInput] = useState("10");
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [budgetPopoverOpen, setBudgetPopoverOpen] = useState(false);
  const [userEmail, setUserEmail] = useState<string>("");

  useEffect(() => {
    setUserEmail(getUserEmail());
    const onAuth = () => setUserEmail(getUserEmail());
    window.addEventListener(AUTH_EVENT, onAuth);
    return () => window.removeEventListener(AUTH_EVENT, onAuth);
  }, []);

  useEffect(() => {
    setRole(getUserRole());
    setTenantIdState(getTenantId());
    void ensureAuth().catch(() => { /* health/panels will surface backend errors */ });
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
      if (!cancelled) { setHealth(h); setLoading(false); }
    };
    void load();
    const interval = setInterval(load, 5000);
    return () => { cancelled = true; clearInterval(interval); };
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
      if (result.status === "offline") alert("Backend is offline. Start the API to reset demo state.");
    } finally { setResetLoading(false); }
  };

  const handleRoleChange = (next: UserRole) => {
    void (async () => {
      try { await setUserRole(next); setRole(next); } catch (e) { alert(e instanceof Error ? e.message : "Role switch failed"); }
    })();
  };
  const handleTenantChange = (next: TenantId) => {
    void (async () => {
      try { await setTenantId(next); setTenantIdState(next); } catch (e) { alert(e instanceof Error ? e.message : "Tenant switch failed"); }
    })();
  };

  const handleBudgetSave = async () => {
    const value = Number(budgetInput);
    if (!Number.isFinite(value) || value < 0) return;
    setBudgetSaving(true);
    try {
      const updated = await setTenantBudget(value);
      if (updated) setBudget(updated);
    } finally { setBudgetSaving(false); }
  };

  const scrollToHitlQueue = () => {
    const el = document.getElementById("hitl-approval-queue");
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    if (typeof (el as HTMLElement).focus === "function") {
      (el as HTMLElement).focus({ preventScroll: true });
    }
    el.classList.remove("hitl-highlight");
    // Force a reflow so the highlight animation restarts on every click.
    void (el as HTMLElement).offsetWidth;
    el.classList.add("hitl-highlight");
    window.setTimeout(() => el.classList.remove("hitl-highlight"), 2400);
  };

  const fire = (name: string, detail?: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));
  const onHoverGlow = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };

  return (
    <>
      <header onMouseMove={onHoverGlow} className="cursor-glow lux-panel lux-noise sticky top-0 z-40 mx-3 mt-3 h-14 rounded-2xl border border-white/15 bg-white/[0.05] backdrop-blur-xl backdrop-saturate-150 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2),0_12px_32px_rgba(0,0,0,0.28)]">
        <div className="glow-layer" />
        <div className="relative flex h-full items-center justify-between px-4 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500/20 via-pink-500/20 to-yellow-400/20 border border-white/20 flex items-center justify-center shadow-[0_0_28px_rgba(236,72,153,0.2),inset_0_1px_1px_rgba(255,255,255,0.25)] shrink-0">
              <Activity className="w-4 h-4 text-pink-300 drop-shadow-[0_0_10px_rgba(236,72,153,0.55)]" />
            </div>
            <div className="min-w-0 hidden sm:block">
              <button
                type="button"
                onClick={onBackToLanding}
                title="Back to Overview"
                className="group flex items-center gap-2 rounded-lg transition-opacity hover:opacity-90"
              >
                <span className="font-semibold text-[15px] text-emerald-50 tracking-tight">OpsFlow AI</span>
                <span className="text-[10px] font-semibold bg-pink-500/15 text-pink-200 px-1.5 py-0.5 rounded-md border border-pink-400/35 shadow-[0_0_18px_rgba(236,72,153,0.16),inset_0_1px_1px_rgba(255,255,255,0.18)] backdrop-blur-xl tracking-tight">Agentic Engine</span>
              </button>
            </div>
            <ViewSwitcher view={view} onChange={(next) => onViewChange?.(next)} />
          </div>

          <div className="flex items-center gap-2 flex-nowrap justify-end min-w-0">
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden md:inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.09] px-3 py-1.5 text-[11px] text-white/65 transition-all duration-300 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)] backdrop-blur-xl"
              title="Open command palette (Ctrl+K)"
            >
              <Command className="w-3.5 h-3.5" />
              <span className="tracking-tight">Command</span>
              <kbd className="ml-1 rounded-md border border-white/10 bg-black/20 px-1.5 py-0.5 font-mono text-[10px] text-white/55">⌘K</kbd>
            </button>

            <SystemHealthBadge health={health} />

            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] backdrop-blur-xl backdrop-saturate-150 px-2.5 py-1.5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_8px_18px_rgba(0,0,0,0.16)]">
              <Building2 className="w-3.5 h-3.5 text-emerald-300/80" />
              <span className="hidden md:inline text-[11px] text-emerald-200/60 uppercase tracking-[0.08em]">Tenant</span>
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

            <div className="relative flex items-center gap-1.5 rounded-xl border border-yellow-400/35 bg-yellow-400/10 backdrop-blur-xl backdrop-saturate-150 px-2 py-1 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2),0_0_20px_rgba(250,204,21,0.10)]">
              <span className="text-[10px] text-yellow-100/75 whitespace-nowrap font-medium uppercase tracking-[0.1em]">Spend</span>
              <span className={`font-mono tabular-nums text-xs whitespace-nowrap ${budget?.exceeded ? "text-rose-300" : "text-yellow-300"}`}>
                ${Number(budget?.month_to_date_spend_usd ?? 0).toFixed(2)}/${Number(budget?.monthly_budget_usd ?? 10).toFixed(0)}
              </span>
              <button
                type="button"
                onClick={() => setBudgetPopoverOpen((v) => !v)}
                className="rounded-md border border-yellow-400/30 bg-yellow-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-yellow-100 hover:bg-yellow-400/25 transition-colors"
                title="Set monthly budget cap"
              >
                Set
              </button>
            </div>
            {budgetPopoverOpen && (
              <div className="absolute right-12 top-14 z-50 w-64 rounded-xl border border-white/15 bg-[#06140f]/95 backdrop-blur-xl p-3 shadow-2xl">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    className="flex-1 rounded border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] text-emerald-50/90 outline-none font-mono tabular-nums"
                    title="Monthly budget cap (USD)"
                    aria-label="Monthly budget cap USD"
                  />
                  <button
                    type="button"
                    onClick={() => { void handleBudgetSave(); setBudgetPopoverOpen(false); }}
                    disabled={budgetSaving}
                    className="btn-sheen rounded-lg border border-yellow-400/40 bg-yellow-400/15 px-2.5 py-1.5 text-[11px] font-semibold text-yellow-100 hover:bg-yellow-400/25 disabled:opacity-50 transition-all duration-300"
                    title="Update tenant budget cap"
                  >
                    {budgetSaving ? "..." : "Save"}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] backdrop-blur-xl backdrop-saturate-150 px-2.5 py-1.5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_8px_18px_rgba(0,0,0,0.16)]">
              <UserCircle2 className={`w-3.5 h-3.5 ${userEmail ? "text-emerald-300" : "text-emerald-200/50"}`} />
              <span className="hidden md:inline text-[11px] text-emerald-200/60 uppercase tracking-[0.08em]">User</span>
              {userEmail ? (
                <span className="hidden md:inline text-xs font-medium text-emerald-50/90 max-w-[150px] truncate tracking-tight" title={userEmail}>
                  {userEmail}
                </span>
              ) : (
                <span className="hidden md:inline text-xs text-emerald-200/50">Guest</span>
              )}
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="btn-sheen flex items-center gap-1.5 rounded-lg border border-pink-400/40 bg-gradient-to-r from-pink-600 to-fuchsia-600 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-lg shadow-pink-500/25 transition-all hover:from-pink-500 hover:to-fuchsia-500"
                title="Sign in to the OpsFlow enterprise workspace"
              >
                <Lock className="w-3.5 h-3.5" />
                {userEmail ? "Switch" : "Sign In"}
              </button>
            </div>

            <RoleSwitcher role={role} onChange={handleRoleChange} />

            <button
              type="button"
              onClick={scrollToHitlQueue}
              title={
                role === "admin"
                  ? "HITL approvals enabled — sensitive actions over $500 (refunds, outbound emails) pause for Finance Admin approval. Click to jump to the HITL Approval Queue."
                  : "Sensitive actions over $500 pause for Finance Admin approval. Click to jump to the HITL Approval Queue."
              }
              aria-label="Jump to HITL Approval Queue"
              className={`hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs backdrop-blur-xl transition-all duration-300 hover:-translate-y-0.5 active:scale-[0.99] cursor-pointer ${role === "admin" ? "border-pink-400/35 bg-pink-500/12 text-pink-200 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_0_16px_rgba(236,72,153,0.10)]" : "border-white/15 bg-white/[0.05] text-emerald-100/75 shadow-[inset_0_1px_1px_rgba(255,255,255,0.14)]"}`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="tracking-tight">{role === "admin" ? "HITL approvals enabled" : "Read/act only (no approvals)"}</span>
            </button>

            <button
              onClick={handleReset}
              disabled={resetLoading}
              className="btn-sheen flex items-center justify-center w-8 h-8 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.09] text-emerald-50/90 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)] backdrop-blur-xl"
              title={resetLoading ? "Resetting..." : "Reset Demo State"}
            >
              <RotateCcw className={`w-3.5 h-3.5 ${resetLoading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </header>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onLoadPolicy={() => fire("opsflow:command", { action: "load-policy" })}
        onRunRefundScenario={() => fire("opsflow:command", { action: "run-refund" })}
        onSwitchRole={() => handleRoleChange(role === "admin" ? "agent" : "admin")}
        onSwitchTenant={() => {
          const order: TenantId[] = ["default-org", "acme-corp", "globex-inc"];
          const idx = order.indexOf(tenantId);
          handleTenantChange(order[(idx + 1) % order.length] || "default-org");
        }}
        onExportCsv={async () => {
          try { await exportAuditCsv(); } catch (e) { alert(e instanceof Error ? e.message : "Export failed"); }
        }}
      />

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </>
  );
}
