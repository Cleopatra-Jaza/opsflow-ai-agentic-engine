"use client";

import { LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { TENANT_OPTIONS, login, type TenantId, type UserRole } from "@/lib/api";

type QuickCredential = { label: string; email: string; password: string; role: UserRole };

const QUICK_CREDENTIALS: QuickCredential[] = [
  { label: "Finance Admin", email: "admin@opsflow.ai", password: "admin123", role: "admin" },
  { label: "Support Agent", email: "agent@opsflow.ai", password: "agent123", role: "agent" },
];

type LoginModalProps = {
  open: boolean;
  onClose: () => void;
  onSuccess?: (email: string) => void;
};

export default function LoginModal({ open, onClose, onSuccess }: LoginModalProps) {
  const [email, setEmail] = useState("admin@opsflow.ai");
  const [password, setPassword] = useState("admin123");
  const [tenantId, setTenantId] = useState<TenantId>("default-org");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleQuickFill = (credential: QuickCredential) => {
    setEmail(credential.email);
    setPassword(credential.password);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const state = await login(email.trim(), password, tenantId);
      onSuccess?.(email.trim());
      onClose();
      void state;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed. Check your credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[#06080D]/85 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Enterprise Login"
        className="relative w-full max-w-md relative w-full max-w-md rounded-2xl border border-white/[0.10] bg-[#0C1018]/98 p-6 shadow-[0_30px_80px_rgba(0,0,0,0.55),inset_0_1px_1px_rgba(255,255,255,0.14)]"
      >
        <div className="glow-layer" />
        <div className="relative space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/[0.12] flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]">
                <LockKeyhole className="w-5 h-5 text-rose-300" />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-white tracking-tight">Enterprise Login</h2>
                <p className="text-xs text-white/50">Sign in to the OpsFlow agentic workspace</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close login modal"
              className="rounded-lg border border-white/[0.10] bg-white/[0.05] px-2 py-1 text-white/70 transition-colors hover:bg-white/[0.12]"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-white/50">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-white/[0.10] bg-[#06080D]/60 px-3 py-2.5 text-sm text-white outline-none transition-colors focus:border-white/[0.30] focus:ring-1 focus:ring-white/[0.15] placeholder:text-white/35"
                placeholder="you@company.com"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-white/50">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-white/[0.10] bg-[#06080D]/60 px-3 py-2.5 text-sm text-white outline-none transition-colors focus:border-white/[0.30] focus:ring-1 focus:ring-white/[0.15] placeholder:text-white/35"
                placeholder="••••••••"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-tenant" className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-white/50">
                Tenant
              </label>
              <select
                id="login-tenant"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value as TenantId)}
                className="w-full rounded-lg border border-white/[0.10] bg-[#06080D]/60 px-3 py-2.5 text-sm text-white outline-none transition-colors focus:border-white/[0.30]"
              >
                {TENANT_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#0C1018] text-white/90">
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="obs-btn-primary w-full px-4 py-2.5 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-white/45">
              <span className="h-px flex-1 bg-white/[0.10]" />
              Quick demo credentials
              <span className="h-px flex-1 bg-white/[0.10]" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {QUICK_CREDENTIALS.map((credential) => (
                <button
                  key={credential.label}
                  type="button"
                  onClick={() => handleQuickFill(credential)}
                  className="flex items-center gap-2 rounded-lg border border-white/[0.10] bg-white/[0.05] px-3 py-2 text-left text-xs text-white/85 transition-colors hover:bg-white/[0.1]"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                  <span className="min-w-0">
                    <span className="block font-semibold">{credential.label}</span>
                    <span className="block truncate text-[10px] text-white/50">{credential.email}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-2 text-[11px] text-white/60">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
              Demo access only. Built-in accounts use admin@opsflow.ai / agent@opsflow.ai.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}