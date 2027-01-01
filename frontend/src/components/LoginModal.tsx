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
      <div className="absolute inset-0 bg-[#020b08]/85 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Enterprise Login"
        className="relative w-full max-w-md rounded-2xl border border-white/15 bg-gradient-to-b from-[#0b221a]/98 to-[#06140f]/98 p-6 shadow-[0_30px_80px_rgba(0,0,0,0.55),inset_0_1px_1px_rgba(255,255,255,0.20)]"
      >
        <div className="glow-layer" />
        <div className="relative space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/25 via-pink-500/20 to-yellow-400/20 border border-white/20 flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.22)]">
                <LockKeyhole className="w-5 h-5 text-pink-300" />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-emerald-50 tracking-tight">Enterprise Login</h2>
                <p className="text-xs text-emerald-200/60">Sign in to the OpsFlow agentic workspace</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close login modal"
              className="rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 text-emerald-100/70 transition-colors hover:bg-white/[0.12]"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-200/70">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2.5 text-sm text-emerald-50 outline-none transition-colors focus:border-emerald-400/60 focus:ring-1 focus:ring-emerald-400/40 placeholder:text-emerald-100/30"
                placeholder="you@company.com"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-200/70">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2.5 text-sm text-emerald-50 outline-none transition-colors focus:border-emerald-400/60 focus:ring-1 focus:ring-emerald-400/40 placeholder:text-emerald-100/30"
                placeholder="••••••••"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-tenant" className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-200/70">
                Tenant
              </label>
              <select
                id="login-tenant"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value as TenantId)}
                className="w-full rounded-lg border border-white/15 bg-[#0b221a]/90 px-3 py-2.5 text-sm text-emerald-50 outline-none transition-colors focus:border-emerald-400/60"
              >
                {TENANT_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#0b221a] text-emerald-50/90">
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
              className="btn-sheen w-full flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-pink-600 to-fuchsia-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition-all hover:from-pink-500 hover:to-fuchsia-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-emerald-200/50">
              <span className="h-px flex-1 bg-emerald-500/20" />
              Quick demo credentials
              <span className="h-px flex-1 bg-emerald-500/20" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {QUICK_CREDENTIALS.map((credential) => (
                <button
                  key={credential.label}
                  type="button"
                  onClick={() => handleQuickFill(credential)}
                  className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-2 text-left text-xs text-emerald-100/85 transition-colors hover:bg-white/[0.1]"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0 text-yellow-300" />
                  <span className="min-w-0">
                    <span className="block font-semibold">{credential.label}</span>
                    <span className="block truncate text-[10px] text-emerald-200/60">{credential.email}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-200/70">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
              Demo access only. Built-in accounts use admin@opsflow.ai / agent@opsflow.ai.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}