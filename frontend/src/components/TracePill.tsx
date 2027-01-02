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
          ? "bg-amber-400/10 text-amber-300 border-amber-400/30"
          : "bg-white/[0.05] text-white/45 border-white/[0.10] hover:bg-white/[0.10] hover:text-white/80"
      }`}
    >
      <span className={`w-2 h-2 rounded-full ${active ? "bg-amber-300" : "bg-white/30"}`} />
      {name}
    </button>
  );
}
