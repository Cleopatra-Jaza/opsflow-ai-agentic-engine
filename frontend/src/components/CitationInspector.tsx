"use client";

import { BookOpen, Copy, FileText, Hash, ShieldCheck, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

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
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    const text = [
      `Citation: ${citation}`,
      `File: ${filename || "N/A"}`,
      `Section: ${sectionHeader || "N/A"}`,
      "",
      content || "",
    ].join("\n");
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }, [citation, content, filename, sectionHeader]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const confidence = Number.isFinite(rerankScore) && rerankScore > 0 ? rerankScore : null;
  const confidenceLabel =
    confidence === null
      ? "Metadata match"
      : confidence >= 0.7
        ? "High confidence"
        : confidence >= 0.4
          ? "Medium confidence"
          : "Retrieved evidence";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Citation evidence">
      <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-2xl bg-slate-900/95 border border-slate-700/80 rounded-xl shadow-2xl flex flex-col max-h-[85vh] ring-1 ring-white/5">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-slate-100 tracking-tight">Citation Evidence</h3>
              <p className="text-xs text-slate-400 mt-0.5">Source-backed policy reference</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-100 transition-colors" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-indigo-400/25 bg-indigo-500/10 text-indigo-200 text-xs font-semibold">
              <Hash className="w-3 h-3" />
              {citation || `[Page ${pageNumber || "?"}]`}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-700 bg-slate-800/80 text-slate-200 text-xs">
              <FileText className="w-3 h-3 text-slate-400" />
              <span className="truncate max-w-[320px]">{filename || "Policy document"}</span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-700/80 bg-slate-950/50 p-3">
              <div className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-1.5">Section</div>
              <div className="text-sm text-slate-200 leading-relaxed">{sectionHeader || "Referenced policy section"}</div>
            </div>
            <div className="rounded-lg border border-slate-700/80 bg-slate-950/50 p-3">
              <div className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-1.5">Retrieval Confidence</div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-sm text-slate-200">{confidenceLabel}</span>
              </div>
              <div className="mt-2 text-xs text-slate-400 font-mono">
                rerank_score: {confidence !== null ? confidence.toFixed(4) : "n/a"}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-slate-400 uppercase tracking-wide">Source Passage</div>
              <div className="text-xs text-slate-400">Page {pageNumber || "?"}</div>
            </div>
            <div className="rounded-xl border border-indigo-500/15 bg-slate-950/70 p-4 shadow-inner">
              <div className="border-l-2 border-indigo-400/60 pl-4">
                <p className="text-sm text-slate-200 leading-7 whitespace-pre-wrap break-words">
                  {content && content.trim()
                    ? content
                    : "Source excerpt metadata is available for this citation. The answer above was grounded on this policy page/section."}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/60 flex items-center justify-between gap-3">
          <div className="text-xs text-slate-400">Press <span className="font-mono text-slate-300">Esc</span> to close</div>
          <button
            onClick={handleCopy}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
            {copied ? "Copied" : "Copy Evidence"}
          </button>
        </div>
      </div>
    </div>
  );
}
