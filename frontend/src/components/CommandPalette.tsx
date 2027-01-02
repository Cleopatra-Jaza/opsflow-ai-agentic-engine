"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, Command, Download, FileText, Search, ShieldAlert, UserCircle2 } from "lucide-react";

type CommandItem = {
  id: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  tone: "emerald" | "pink" | "yellow" | "neutral";
  run: () => void;
};

export default function CommandPalette({
  open,
  onOpenChange,
  onLoadPolicy,
  onRunRefundScenario,
  onSwitchRole,
  onSwitchTenant,
  onExportCsv,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onLoadPolicy: () => void;
  onRunRefundScenario: () => void;
  onSwitchRole: () => void;
  onSwitchTenant: () => void;
  onExportCsv: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<CommandItem[]>(
    () => [
      { id: "load-policy", label: "Load Sample Policy PDF", hint: "RAG / knowledge base", icon: <FileText className="w-4 h-4" />, tone: "emerald", run: onLoadPolicy },
      { id: "run-refund", label: "Run High-Risk Refund Scenario ($750)", hint: "HITL approval gate", icon: <ShieldAlert className="w-4 h-4" />, tone: "pink", run: onRunRefundScenario },
      { id: "switch-role", label: "Switch Role: Finance Admin / Support Agent", hint: "RBAC control", icon: <UserCircle2 className="w-4 h-4" />, tone: "neutral", run: onSwitchRole },
      { id: "switch-tenant", label: "Switch Tenant: Acme Corp / Globex Inc", hint: "Multi-tenant context", icon: <Building2 className="w-4 h-4" />, tone: "yellow", run: onSwitchTenant },
      { id: "export-csv", label: "Export Compliance Audit CSV", hint: "Audit evidence", icon: <Download className="w-4 h-4" />, tone: "neutral", run: onExportCsv },
    ],
    [onExportCsv, onLoadPolicy, onRunRefundScenario, onSwitchRole, onSwitchTenant]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => `${i.label} ${i.hint ?? ""}`.toLowerCase().includes(q));
  }, [items, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
      if (!open) return;
      if (e.key === "Escape") onOpenChange(false);
      if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, Math.max(filtered.length - 1, 0))); }
      if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
      if (e.key === "Enter") {
        const item = filtered[active];
        if (item) { e.preventDefault(); item.run(); onOpenChange(false); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, filtered, onOpenChange, open]);

  if (!open) return null;

  const toneClass = (tone: CommandItem["tone"], isActive: boolean) => {
    const map = {
      emerald: isActive ? "border-emerald-400/40 bg-emerald-500/14 text-emerald-50 shadow-[0_0_0_1px_rgba(16,185,129,0.12)]" : "border-transparent hover:border-emerald-400/25 hover:bg-emerald-500/8",
      pink: isActive ? "border-rose-400/40 bg-rose-400/14 text-rose-50 shadow-[0_0_0_1px_rgba(244,63,94,0.12)]" : "border-transparent hover:border-rose-400/25 hover:bg-rose-400/8",
      yellow: isActive ? "border-amber-400/40 bg-amber-400/14 text-amber-50 shadow-[0_0_0_1px_rgba(245,158,11,0.10)]" : "border-transparent hover:border-amber-400/25 hover:bg-amber-400/8",
      neutral: isActive ? "border-white/[0.28] bg-white/[0.10] text-white" : "border-transparent hover:border-white/[0.14] hover:bg-white/[0.05]",
    } as const;
    return map[tone];
  };
  const iconTone = (tone: CommandItem["tone"]) => tone === "emerald" ? "text-emerald-300 bg-emerald-500/12 border-emerald-400/25" : tone === "pink" ? "text-rose-300 bg-rose-400/12 border-rose-400/25" : tone === "yellow" ? "text-amber-300 bg-amber-400/12 border-amber-400/25" : "text-white/70 bg-white/[0.06] border-white/[0.12]";

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="absolute inset-0 bg-[#050b0a]/55 backdrop-blur-md" onClick={() => onOpenChange(false)} />
      <div className="relative w-full max-w-2xl rounded-2xl border border-white/15 bg-white/[0.06] backdrop-blur-2xl backdrop-saturate-150 shadow-[inset_0_1px_1px_rgba(255,255,255,0.22),0_24px_80px_rgba(0,0,0,0.45)] animate-fade-slide-up overflow-hidden lux-noise">
        <div className="glow-layer" />
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10">
          <div className="w-8 h-8 rounded-lg border border-white/15 bg-white/[0.05] flex items-center justify-center text-white/70 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)]">
            <Command className="w-4 h-4" />
          </div>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command..."
            className="flex-1 bg-transparent outline-none text-sm text-emerald-50 placeholder:text-white/35"
          />
          <span className="text-[11px] text-white/45 border border-white/10 rounded-md px-1.5 py-0.5">Esc</span>
        </div>
        <div className="p-2 max-h-[50vh] overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-sm text-white/45">No commands found.</div>
          ) : (
            <div className="space-y-1">
              {filtered.map((item, idx) => (
                <button
                  key={item.id}
                  onMouseEnter={() => setActive(idx)}
                  onClick={() => { item.run(); onOpenChange(false); }}
                  className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl border text-left transition-all duration-200 ${toneClass(item.tone, idx === active)}`}
                >
                  <span className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)] ${iconTone(item.tone)}`}>
                    {item.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <div className="text-sm font-medium tracking-tight text-white/92 truncate">{item.label}</div>
                    {item.hint && <div className="text-[11px] text-white/45 mt-0.5">{item.hint}</div>}
                  </span>
                  {idx === active && <span className="text-[10px] text-white/40 border border-white/10 rounded px-1.5 py-0.5">Enter</span>}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="px-4 py-2.5 border-t border-white/10 flex items-center justify-between text-[11px] text-white/40">
          <span>Executive Command Palette</span>
          <span className="flex items-center gap-2"><span>↑↓ navigate</span><span>↵ run</span></span>
        </div>
      </div>
    </div>
  );
}
