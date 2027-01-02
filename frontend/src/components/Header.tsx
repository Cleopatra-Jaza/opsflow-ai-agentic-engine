"use client";

import { Activity, Building2, Command, Lock, RotateCcw, Shield, UserCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import CommandPalette from "@/components/CommandPalette";
import LoginModal from "@/components/LoginModal";
import { ensureAuth, exportAuditCsv, getHealth, getTenantBudget, getTenantId, getUserEmail, getUserRole, HealthStatus, resetCrm, ROLE_EVENT, setTenantBudget, setTenantId, setUserRole, TENANT_EVENT, TENANT_OPTIONS, AUTH_EVENT, DEMO_FALLBACK_EVENT, isDemoFallback, type TenantBudgetStatus, type TenantId, type UserRole } from "@/lib/api";

function SystemHealthBadge({ health }: { health: HealthStatus | null }) {
  const backend = health?.status ?? "unknown";
  const postgres = health?.postgres ?? "unknown";
  const redis = health?.redis ?? "unknown";
  const allOk = backend === "ok" && postgres === "ok" && redis === "ok";
  const allOffline = backend === "offline" && postgres === "offline" && redis === "offline";
  const label = allOk ? "System Healthy" : allOffline ? "System Offline" : "System Degraded";
  const dot = allOk ? "bg-emerald-400" : allOffline ? "bg-rose-400" : "bg-amber-400";
  const title = `Backend: ${backend}\nPostgres: ${postgres}\nRedis: ${redis}`;

  return (
    <span
      className="obs-surface inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium text-white/70 whitespace-nowrap"
      title={title}
      aria-label={`System health. ${title.replace(/\n/g, ", ")}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      <span className="tracking-tight">{label}</span>
    </span>
  );
}

function RoleSwitcher({ role, onChange }: { role: UserRole; onChange: (role: UserRole) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.04] p-1">
      <div className="hidden md:flex items-center gap-1.5 px-2 text-[11px] text-white/40 uppercase tracking-[0.08em]">
        <UserCircle2 className="w-3.5 h-3.5" />
        <span>Role</span>
      </div>
      <button
        type="button"
        onClick={() => onChange("agent")}
        className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-200 ${role === "agent" ? "bg-white/[0.12] text-white border border-white/[0.15]" : "text-white/50 hover:text-white/80 hover:bg-white/[0.06]"}`}
        aria-pressed={role === "agent"}
        title="Can chat and trigger workflows; cannot approve sensitive actions"
      >
        Support Agent
      </button>
      <button
        type="button"
        onClick={() => onChange("admin")}
        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors duration-200 ${role === "admin" ? "bg-white/[0.12] text-white border border-white/[0.15]" : "text-white/50 hover:text-white/80 hover:bg-white/[0.06]"}`}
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
    <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.04] p-1" role="tablist" aria-label="Workspace view">
      <button
        type="button"
        role="tab"
        aria-selected={view === "console"}
        onClick={() => onChange("console")}
        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-200 ${view === "console" ? "bg-white/[0.12] text-white border border-white/[0.15]" : "text-white/50 hover:text-white/80 hover:bg-white/[0.06]"}`}
      >
        Agent Console
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={view === "dashboard"}
        onClick={() => onChange("dashboard")}
        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-200 ${view === "dashboard" ? "bg-white/[0.12] text-white border border-white/[0.15]" : "text-white/50 hover:text-white/80 hover:bg-white/[0.06]"}`}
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
  const [demoFallback, setDemoFallback] = useState(false);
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

  useEffect(() => {
    const sync = () => setDemoFallback(isDemoFallback());
    sync();
    window.addEventListener(DEMO_FALLBACK_EVENT, sync);
    return () => window.removeEventListener(DEMO_FALLBACK_EVENT, sync);
  }, []);

  return (
    <>
      <header onMouseMove={onHoverGlow} className="sticky top-0 z-40 mx-3 mt-3">
        <div className="obs-surface-subtle flex h-14 items-center justify-between gap-3 rounded-2xl border-b-0 px-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/[0.12] flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4 text-white/70" />
            </div>
            <div className="min-w-0 hidden sm:block">
              <button
                type="button"
                onClick={onBackToLanding}
                title="Back to Overview"
                className="group flex items-center gap-2 rounded-lg transition-opacity hover:opacity-90"
              >
                <span className="font-semibold text-[15px] text-white tracking-tight">OpsFlow AI</span>
                <span className="text-[10px] font-semibold bg-white/[0.06] text-white/50 px-1.5 py-0.5 rounded-md border border-white/[0.10] tracking-tight">Agentic Engine</span>
              </button>
            </div>
            <ViewSwitcher view={view} onChange={(next) => onViewChange?.(next)} />
          </div>

          <div className="flex items-center gap-2 flex-nowrap justify-end min-w-0">
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden md:inline-flex items-center gap-2 rounded-xl border border-white/[0.10] bg-white/[0.05] hover:bg-white/[0.10] px-3 py-1.5 text-[11px] text-zinc-200 transition-colors duration-200"
              title="Open command palette (Ctrl+K)"
            >
              <Command className="w-3.5 h-3.5" />
              <span className="tracking-tight">Command</span>
              <kbd className="ml-1 rounded-md border border-white/[0.10] bg-black/20 px-1.5 py-0.5 font-mono text-[10px] text-white/40">⌘K</kbd>
            </button>

            <SystemHealthBadge health={health} />

            {demoFallback && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.05] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-white/60"
                title="Interactive cloud preview running without a live backend"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Cloud Demo Mode
              </span>
            )}

            <div className="obs-surface-subtle flex items-center gap-2 rounded-xl px-2.5 py-1.5">
              <Building2 className="w-3.5 h-3.5 text-white/40" />
              <span className="hidden md:inline text-[11px] text-white/40 uppercase tracking-[0.08em]">Tenant</span>
              <select
                value={tenantId}
                onChange={(e) => handleTenantChange(e.target.value as TenantId)}
                className="bg-transparent text-xs text-white/80 outline-none cursor-pointer"
                aria-label="Tenant selector"
                title="Select tenant context (sends X-Tenant-ID)"
              >
                {TENANT_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#0C1018] text-white/80">{t.label}</option>
                ))}
              </select>
            </div>

            <div className="obs-surface-subtle flex items-center gap-2 rounded-xl px-2.5 py-1.5">
              <span className="text-[10px] text-white/40 whitespace-nowrap font-medium uppercase tracking-[0.1em]">Spend</span>
              <span className={`font-mono tabular-nums text-xs whitespace-nowrap ${budget?.exceeded ? "text-rose-300" : "text-white/80"}`}>
                ${Number(budget?.month_to_date_spend_usd ?? 0).toFixed(2)}/${Number(budget?.monthly_budget_usd ?? 10).toFixed(0)}
              </span>
              <button
                type="button"
                onClick={() => setBudgetPopoverOpen((v) => !v)}
                className="rounded-md border border-white/[0.10] bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-semibold text-white/70 hover:bg-white/[0.10] transition-colors"
                title="Set monthly budget cap"
              >
                Set
              </button>
            </div>
            {budgetPopoverOpen && (
              <div className="absolute right-12 top-14 z-50 w-64 rounded-xl border border-white/[0.10] bg-[#0C1018]/95 p-3 shadow-2xl backdrop-blur-xl">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    className="obs-input flex-1 rounded-md px-2 py-1.5 text-xs font-mono tabular-nums"
                    title="Monthly budget cap (USD)"
                    aria-label="Monthly budget cap USD"
                  />
                  <button
                    type="button"
                    onClick={() => { void handleBudgetSave(); setBudgetPopoverOpen(false); }}
                    disabled={budgetSaving}
                    className="obs-btn-glass rounded-md px-2.5 py-1.5 text-xs font-medium disabled:opacity-50"
                    title="Update tenant budget cap"
                  >
                    {budgetSaving ? "..." : "Save"}
                  </button>
                </div>
              </div>
            )}

            <div className="obs-surface-subtle flex items-center gap-2 rounded-xl px-2.5 py-1.5">
              <UserCircle2 className={`w-3.5 h-3.5 ${userEmail ? "text-white/70" : "text-white/30"}`} />
              <span className="hidden md:inline text-[11px] text-white/40 uppercase tracking-[0.08em]">User</span>
              {userEmail ? (
                <span className="hidden md:inline text-xs font-medium text-white/80 max-w-[150px] truncate tracking-tight" title={userEmail}>
                  {userEmail}
                </span>
              ) : (
                <span className="hidden md:inline text-xs text-white/40">Guest</span>
              )}
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="bg-white text-zinc-950 hover:bg-zinc-200 font-medium border border-white/20 shadow-none flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] transition-colors duration-200"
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
              className={`hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs transition-colors duration-200 ${role === "admin" ? "border-white/[0.14] bg-white/[0.08] text-amber-200/90 hover:bg-white/[0.12]" : "border-white/[0.10] bg-white/[0.04] text-white/60 hover:bg-white/[0.08]"}`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="tracking-tight">{role === "admin" ? "HITL approvals enabled" : "Read/act only (no approvals)"}</span>
            </button>

            <button
              onClick={handleReset}
              disabled={resetLoading}
              className="obs-btn-glass flex items-center justify-center w-8 h-8 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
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