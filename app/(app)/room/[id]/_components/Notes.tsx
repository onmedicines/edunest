"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Download, Sparkles } from "lucide-react";
import { saveNotes } from "@/actions/notes";
import { appendSummaryToNotes, summaryMarkdown } from "@/lib/utils";
import type { RoomSummary } from "@/types/database";
import { SummaryPanel } from "./SummaryPanel";

type NotesMode = "edit" | "preview" | "split";

interface NotesProps {
  roomId: string;
  roomName: string;
  content: string;
  onChange: (content: string) => void;
  summary: RoomSummary | null;
  isSummarizing: boolean;
  summaryError: string | null;
  onSummarize: () => void;
  /** Resources count as something to summarize, even with no notes. */
  hasResources: boolean;
  /** The notes or resources changed since the summary was made. */
  isSummaryOutdated: boolean;
}

export function Notes({
  roomId,
  roomName,
  content,
  onChange,
  summary,
  isSummarizing,
  summaryError,
  onSummarize,
  hasResources,
  isSummaryOutdated,
}: NotesProps) {
  const [mode, setMode] = useState<NotesMode>("split");
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRef = useRef(content);

  // Debounced persistence
  useEffect(() => {
    if (content === lastSavedRef.current) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      lastSavedRef.current = content;
      startTransition(async () => {
        await saveNotes(roomId, content);
      });
    }, 500);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [content, roomId]);

  const hasNotes = content.trim().length > 0;
  const canSummarize = hasNotes || hasResources;

  const handleSummaryClick = () => {
    if (summaryOpen) {
      setSummaryOpen(false);
      return;
    }
    setSummaryOpen(true);
    if (!summary && !isSummarizing) onSummarize();
  };

  const modes: { id: NotesMode; label: string }[] = [
    { id: "edit", label: "Edit" },
    { id: "split", label: "Split" },
    { id: "preview", label: "Preview" },
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div
        className="flex items-center justify-between px-4 py-2 border-b gap-3"
        style={{ borderColor: "var(--zen-border)", background: "var(--zen-surface-2)" }}
      >
        <div className="flex gap-1">
          {modes.map((m) => (
            <button
              key={m.id}
              onClick={() => setMode(m.id)}
              className="px-3 py-1 text-xs rounded-md font-medium transition-colors"
              style={{
                background: mode === m.id ? "var(--zen-sage-light)" : "transparent",
                color: mode === m.id ? "var(--zen-sage-dark)" : "var(--zen-muted)",
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline text-xs" style={{ color: "var(--zen-muted)" }}>
            {isPending ? "Saving…" : "Markdown supported"}
          </span>
          <button
            onClick={handleSummaryClick}
            disabled={!canSummarize && !summary}
            aria-expanded={summaryOpen}
            className="flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors disabled:opacity-40"
            style={{ background: "var(--zen-sage-light)", color: "var(--zen-sage-dark)" }}
            title="Get the important points from the notes and resources, using Google Gemini"
          >
            <Sparkles className="w-3 h-3" />
            Summarize
            {isSummaryOutdated && (
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: "var(--zen-blue)" }}
                aria-label="(summary out of date)"
              />
            )}
          </button>
          <button
            onClick={() => {
              const blob = new Blob([content], { type: "text/markdown" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              const slug = roomName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
              a.download = `${slug}-${new Date().toISOString().slice(0, 10)}.md`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            disabled={!content}
            className="flex items-center gap-1 text-xs px-2 py-1 rounded-md transition-colors disabled:opacity-40"
            style={{ color: "var(--zen-sage-dark)" }}
            title="Download notes as Markdown"
          >
            <Download className="w-3 h-3" />
            Download
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-hidden flex relative">
        {/* Editor / Preview */}
        <div className="flex-1 min-w-0 overflow-hidden flex flex-col md:flex-row">
          {/* Editor pane */}
          {(mode === "edit" || mode === "split") && (
            <div
              className={`flex flex-col ${
                mode === "split"
                  ? summaryOpen
                    ? "w-full 2xl:w-1/2 h-full 2xl:border-r"
                    : "w-full md:w-1/2 h-1/2 md:h-full border-b md:border-b-0 md:border-r"
                  : "w-full h-full"
              }`}
              style={{ borderColor: "var(--zen-border)" }}
            >
              <textarea
                value={content}
                onChange={(e) => onChange(e.target.value)}
                placeholder="# Your notes\n\nStart typing in Markdown…"
                className="flex-1 resize-none p-4 text-sm focus:outline-none font-mono leading-relaxed"
                style={{
                  background: "var(--zen-surface)",
                  color: "var(--zen-text)",
                  border: "none",
                  height: "100%",
                }}
                spellCheck={false}
              />
            </div>
          )}

          {/* Preview pane */}
          {(mode === "preview" || mode === "split") && (
            <div
              className={`overflow-auto p-4 md-preview ${
                mode === "split"
                  ? summaryOpen
                    ? "hidden 2xl:block 2xl:w-1/2 h-full" // no room beside the summary until 2xl
                    : "w-full md:w-1/2 h-1/2 md:h-full"
                  : "w-full h-full"
              }`}
              style={{ background: "var(--zen-surface)" }}
            >
              {content ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
              ) : (
                <p style={{ color: "var(--zen-muted)" }} className="text-sm italic">
                  Preview will appear here…
                </p>
              )}
            </div>
          )}
        </div>

        {summaryOpen && (
          <SummaryPanel
            summary={summary}
            isSummarizing={isSummarizing}
            error={summaryError}
            canSummarize={canSummarize}
            isOutdated={isSummaryOutdated}
            isInNotes={!!summary && content.includes(summaryMarkdown(summary))}
            onSummarize={onSummarize}
            onAddToNotes={() => summary && onChange(appendSummaryToNotes(content, summary))}
            onClose={() => setSummaryOpen(false)}
          />
        )}
      </div>
    </div>
  );
}
