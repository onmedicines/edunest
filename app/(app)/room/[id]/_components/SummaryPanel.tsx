"use client";

import { Loader2, RefreshCw, X } from "lucide-react";
import type { RoomSummary } from "@/types/database";

interface SummaryPanelProps {
  summary: RoomSummary | null;
  isSummarizing: boolean;
  error: string | null;
  canSummarize: boolean;
  onSummarize: () => void;
  onClose: () => void;
}

export function SummaryPanel({
  summary,
  isSummarizing,
  error,
  canSummarize,
  onSummarize,
  onClose,
}: SummaryPanelProps) {
  return (
    <aside
      aria-label="Notes summary"
      className="absolute inset-0 z-10 md:static md:w-80 flex-shrink-0 flex flex-col md:border-l"
      style={{ borderColor: "var(--zen-border)", background: "var(--zen-surface)" }}
    >
      <div
        className="flex items-center justify-between px-4 py-2 border-b"
        style={{ borderColor: "var(--zen-border)" }}
      >
        <h2 className="text-sm font-semibold" style={{ color: "var(--zen-text)" }}>
          Important points
        </h2>
        <div className="flex items-center gap-1" style={{ color: "var(--zen-muted)" }}>
          <button
            onClick={onSummarize}
            disabled={isSummarizing || !canSummarize}
            className="p-1 rounded hover:opacity-70 transition-opacity disabled:opacity-40"
            aria-label="Summarize again"
            title="Summarize again"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onClose}
            className="p-1 rounded hover:opacity-70 transition-opacity"
            aria-label="Close summary"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4 space-y-4 text-sm" aria-live="polite">
        {isSummarizing && (
          <p className="flex items-center gap-2" style={{ color: "var(--zen-muted)" }}>
            <Loader2 className="w-4 h-4 animate-spin" />
            Reading the notes…
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-md px-3 py-2 text-xs"
            style={{ background: "var(--zen-error-light)", color: "var(--zen-error)" }}
          >
            {error}
          </p>
        )}

        {summary && (
          <>
            <ul className="list-disc pl-4 space-y-2" style={{ color: "var(--zen-text)" }}>
              {summary.points.map((point, i) => (
                <li key={i}>{point}</li>
              ))}
            </ul>
            {summary.created_at && (
              <p className="text-xs" style={{ color: "var(--zen-muted)" }}>
                Summarized by {summary.created_username},{" "}
                {new Date(summary.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
              </p>
            )}
          </>
        )}
      </div>

      <p
        className="px-4 py-2 text-xs border-t"
        style={{ borderColor: "var(--zen-border)", color: "var(--zen-muted)" }}
      >
        Made by Google Gemini from this room&apos;s notes, which are sent to Google. Keep personal
        details out of them.
      </p>
    </aside>
  );
}
