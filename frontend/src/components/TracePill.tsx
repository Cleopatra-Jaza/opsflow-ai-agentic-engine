"use client";

export interface TracePillProps {
  active: boolean;
  name: string;
  onClick?: () => void;
}

export function TracePill({ active, name, onClick }: TracePillProps) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium border transition-colors ${
        active
          ? "bg-cyan-500/10 text-cyan-400 border-cyan-500/30"
          : "bg-slate-900 text-slate-500 border-slate-700/30 hover:bg-slate-800 hover:text-slate-300"
      }`}
    >
      <span className={`w-2 h-2 rounded-full ${active ? "bg-cyan-400" : "bg-slate-600"}`} />
      {name}
    </button>
  );
}
