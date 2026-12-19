"use client";

import { Check, ExternalLink, FilePlus2, Loader2, RefreshCw, X } from "lucide-react";
import type { RoomSummary } from "@/types/database";

interface SummaryPanelProps {
  summary: RoomSummary | null;
  isSummarizing: boolean;
  error: string | null;
  canSummarize: boolean;
  isOutdated: boolean;
  isInNotes: boolean;
  onSummarize: () => void;
  onAddToNotes: () => void;
  onClose: () => void;
}

export function SummaryPanel({
  summary,
  isSummarizing,
  error,
  canSummarize,
  isOutdated,
  isInNotes,
  onSummarize,
  onAddToNotes,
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
            Reading the notes and resources. This can take a minute or two…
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

        {summary && isOutdated && !isSummarizing && (
          <div
            className="flex items-center justify-between gap-2 rounded-md px-3 py-2 text-xs"
            style={{ background: "var(--zen-surface-2)", color: "var(--zen-text)", border: "1px solid var(--zen-border)" }}
          >
            <span>
              <strong>Out of date.</strong> The notes or resources changed since this summary.
            </span>
            <button
              onClick={onSummarize}
              disabled={!canSummarize}
              className="flex-shrink-0 font-medium underline underline-offset-2 hover:opacity-70 disabled:opacity-40"
            >
              Refresh
            </button>
          </div>
        )}

        {summary && (
          <>
            <ul className="list-disc pl-4 space-y-2" style={{ color: "var(--zen-text)" }}>
              {summary.points.map((point, i) => (
                <li key={i}>{point}</li>
              ))}
            </ul>
            {summary.resources?.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--zen-muted)" }}>
                  From the resources
                </h3>
                <ul className="space-y-2">
                  {summary.resources.map((r) => (
                    <li key={r.id} style={{ color: "var(--zen-text)" }}>
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium underline underline-offset-2 hover:opacity-70"
                      >
                        {r.title}
                        <ExternalLink className="w-3 h-3 flex-shrink-0" />
                      </a>
                      <p className="mt-0.5">{r.takeaway}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {summary.unread?.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--zen-muted)" }}>
                  Couldn&apos;t read
                </h3>
                <ul className="space-y-1.5 text-xs" style={{ color: "var(--zen-muted)" }}>
                  {summary.unread.map((r) => (
                    <li key={r.id}>
                      <span className="font-medium" style={{ color: "var(--zen-text)" }}>{r.title}</span>
                      {" — "}
                      {r.reason}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <button
              onClick={onAddToNotes}
              disabled={isInNotes}
              className="flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors disabled:opacity-60"
              style={{ background: "var(--zen-sage-light)", color: "var(--zen-sage-dark)" }}
              title="Add the summary to the end of the notes"
            >
              {isInNotes ? <Check className="w-3 h-3" /> : <FilePlus2 className="w-3 h-3" />}
              {isInNotes ? "Added to notes" : "Add to notes"}
            </button>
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
        Made by Google Gemini from this room&apos;s notes and resources, which are sent to Google.
        Keep personal details out of them. Google Docs can&apos;t be read.
      </p>
    </aside>
  );
}
