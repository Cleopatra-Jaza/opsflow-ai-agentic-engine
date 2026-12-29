"use client";

import { Copy, FileText, X } from "lucide-react";
import { useCallback } from "react";

interface CitationInspectorProps {
  open: boolean;
  onClose: () => void;
  citation: string;
  pageNumber: number;
  sectionHeader: string | null;
  filename: string;
  content: string;
  rerankScore: number;
}

export function CitationInspector({
  open,
  onClose,
  citation,
  pageNumber,
  sectionHeader,
  filename,
  content,
  rerankScore,
}: CitationInspectorProps) {
  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(content);
  }, [content]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-lg shadow-2xl flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
          <h3 className="font-semibold text-slate-100">Citation Inspector</h3>
          <button onClick={onClose} className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-cyan-500/20 bg-cyan-500/5 text-cyan-300 text-[10px] font-medium">
                {citation}
              </span>
              <span className="text-xs text-slate-500">{filename}</span>
            </div>

            <div className="space-y-1 pt-1 border-t border-slate-800/50">
              <div className="text-xs font-medium text-slate-400 uppercase tracking-tighter">Section</div>
              <div className="text-sm text-slate-300">{sectionHeader || "—"}</div>
            </div>

            <div className="space-y-1 pt-2 border-t border-slate-800/50">
              <div className="text-xs font-medium text-slate-400 uppercase tracking-tighter">Re-Rank Score</div>
              <div className="text-sm text-slate-300 font-mono">{rerankScore.toFixed(4)}</div>
            </div>

            <div className="space-y-1 pt-3 border-t border-slate-800/50">
              <div className="text-xs font-medium text-slate-400 uppercase tracking-tighter">Source Excerpt</div>
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-slate-200 text-sm font-mono leading-relaxed whitespace-pre-wrap break-words">
                {content}
              </div>
            </div>
          </div>
        </div>
        <div className="px-4 py-3 border-t border-slate-800 bg-slate-900/50 flex justify-end gap-2">
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
          >
            <Copy className="w-3 h-3" />
            Copy Excerpt
          </button>
        </div>
      </div>
    </div>
  );
}
