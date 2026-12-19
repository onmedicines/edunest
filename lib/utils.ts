import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { ResourceType, RoomSummary } from "@/types/database";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const s = (seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

export function getRemainingSeconds(state: {
  startedAt: string | null;
  isRunning: boolean;
  remainingAtPause: number;
}): number {
  if (!state.isRunning || !state.startedAt) return state.remainingAtPause;
  const elapsedMs = Date.now() - new Date(state.startedAt).getTime();
  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  return Math.max(0, state.remainingAtPause - elapsedSeconds);
}

export function detectResourceType(url: string): ResourceType {
  if (/youtube\.com|youtu\.be/.test(url)) return "youtube";
  if (/docs\.google\.com/.test(url)) return "google-docs";
  if (/github\.com/.test(url)) return "github";
  if (/notion\.so/.test(url)) return "notion";
  if (/\.pdf($|\?)/.test(url)) return "pdf";
  return "link";
}

const VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;

/** Gets the 11-character video id from a YouTube link, or from a bare id. */
export function extractVideoId(input: string): string | null {
  const text = input.trim();
  if (VIDEO_ID.test(text)) return text;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") {
    id = url.pathname.split("/")[1] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = url.searchParams.get("v");
    if (!id) {
      const match = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
      id = match?.[1] ?? null;
    }
  }
  return id && VIDEO_ID.test(id) ? id : null;
}

export function normalizeUrl(url: string): string {
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return `https://${url}`;
  }
  return url;
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function getInitials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function generateAvatarColor(userId: string): string {
  const colors = [
    "#8FBC8F", // sage green
    "#A0C4FF", // dusty blue
    "#B5EAD7", // mint
    "#FFDAC1", // peach
    "#C7CEEA", // lavender
    "#FFB7B2", // blush
    "#E2CFC4", // sand
  ];
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = userId.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

/**
 * Fingerprint of what a summary is made from: the notes and the set of
 * resources. The server saves it with the summary and every browser compares
 * it with the live notes, so both must call this with the same inputs.
 */
export function summarySourceHash(notes: string, resourceIds: string[]): string {
  const text = `${notes.trim()}\u0000${[...resourceIds].sort().join(",")}`;
  // cyrb53: a fast, non-cryptographic 53-bit hash, plenty to spot a change.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * The summary as Markdown, for "Add to notes". Uses the ISO date so every
 * browser builds exactly the same text, whatever its language.
 */
export function summaryMarkdown(summary: RoomSummary): string {
  const date = summary.created_at ? ` (${summary.created_at.slice(0, 10)})` : "";
  const lines = [`## Summary${date}`, "", ...summary.points.map((p) => `- ${p}`)];
  if (summary.resources?.length) {
    lines.push("", "### From the resources", "");
    for (const r of summary.resources) {
      lines.push(`- [${r.title.replace(/[[\]]/g, "")}](<${r.url}>): ${r.takeaway}`);
    }
  }
  return lines.join("\n");
}

/** Appends the summary to the end of the notes, leaving what's there alone. */
export function appendSummaryToNotes(notes: string, summary: RoomSummary): string {
  const body = notes.trimEnd();
  return `${body}${body ? "\n\n" : ""}${summaryMarkdown(summary)}\n`;
}

/**
 * Whether the notes or resources changed since the summary was made. The
 * summary's own text, once added to the notes, doesn't count as a change.
 */
export function isSummaryOutdated(summary: RoomSummary | null, notes: string, resourceIds: string[]): boolean {
  if (!summary?.source_hash) return false; // made before fingerprints existed
  const added = summaryMarkdown(summary);
  const at = notes.lastIndexOf(added);
  const own = at === -1 ? notes : notes.slice(0, at) + notes.slice(at + added.length);
  return summarySourceHash(own, resourceIds) !== summary.source_hash;
}
