import { createClient } from "@/lib/supabase/server";
import { cannotReadReason, geminiErrorMessage, readResource, summarizeRoom, type ResourceMaterial } from "@/lib/gemini";
import { summarySourceHash } from "@/lib/utils";
import type { Resource, RoomSummary, SummaryResource, UnreadResource } from "@/types/database";

// A route handler rather than a server action: Next.js runs a client's server
// actions one at a time, so a slow summary would hold up chat and note saves.
export const maxDuration = 300;

const COOLDOWN_MS = 60_000;
// If a run dies without cleaning up, another may start after this long.
const RUN_EXPIRY_MS = maxDuration * 1000;
const MAX_NOTES_CHARS = 200_000;

// New resources read per summary, and how many at once. The rest wait for the
// next summary, since each one is a separate Gemini request.
const MAX_NEW_READS = 10;
const READ_CONCURRENCY = 4;
// No new read starts after this. A read can take 60s and the final call 90s,
// which still ends before maxDuration.
const READ_BUDGET_MS = 120_000;

type RoomResource = Pick<Resource, "id" | "url" | "title" | "resource_type" | "digest">;

const SETUP_ERROR = "Summaries aren't set up yet. Add SUPABASE_DB_URL to .env.local and restart the app.";

function fail(error: string, status: number) {
  return Response.json({ error }, { status });
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: roomId } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail("Not authenticated.", 401);

  const { data: membership } = await supabase
    .from("room_members")
    .select("room_id")
    .eq("room_id", roomId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership) return fail("Join this room to summarize its notes.", 403);

  if (!process.env.GEMINI_API_KEY) {
    return fail("Summaries aren't set up yet. Add GEMINI_API_KEY to .env.local and restart the app.", 503);
  }

  const { data: note, error: noteError } = await supabase
    .from("notes")
    .select("content")
    .eq("room_id", roomId)
    .maybeSingle();
  if (noteError) return fail("Couldn't read the notes. Please try again.", 500);

  const { data: resourceRows, error: resourcesError } = await supabase
    .from("resources")
    .select("id, url, title, resource_type, digest")
    .eq("room_id", roomId)
    .order("added_at", { ascending: true })
    .limit(100);
  if (resourcesError) {
    console.error("[summary] reading resources failed:", resourcesError.message);
    return fail(SETUP_ERROR, 503);
  }
  const resources = (resourceRows ?? []) as RoomResource[];

  const notes = (note?.content ?? "").trim();
  if (!notes && resources.length === 0) {
    return fail("There are no notes or resources to summarize yet.", 400);
  }
  if (notes.length > MAX_NOTES_CHARS) return fail("These notes are too long to summarize.", 413);

  // Claim the run. The update only matches when nobody else is summarizing and
  // the cooldown is over, so two people clicking together can't both start.
  const { error: insertError } = await supabase
    .from("room_summaries")
    .upsert({ room_id: roomId }, { onConflict: "room_id", ignoreDuplicates: true });
  if (insertError) {
    console.error("[summary] claim failed:", insertError.message);
    return fail(SETUP_ERROR, 503);
  }

  const now = Date.now();
  const startedAt = new Date(now).toISOString();
  const expired = new Date(now - RUN_EXPIRY_MS).toISOString();
  const cooledDown = new Date(now - COOLDOWN_MS).toISOString();

  const { data: claimed, error: claimError } = await supabase
    .from("room_summaries")
    .update({ started_at: startedAt })
    .eq("room_id", roomId)
    .or(`started_at.is.null,started_at.lt."${expired}"`)
    .or(`created_at.is.null,created_at.lt."${cooledDown}"`)
    .select("room_id");
  if (claimError) {
    console.error("[summary] claim failed:", claimError.message);
    return fail("Couldn't start the summary. Please try again.", 500);
  }
  if (claimed.length === 0) {
    return fail("This room was just summarized, or a summary is being made. Please wait a minute.", 429);
  }

  try {
    const { digests, unread } = await readNewResources(supabase, resources, now);

    const read = resources.filter((r) => digests.has(r.id));
    if (!notes && read.length === 0) {
      await supabase.from("room_summaries").update({ started_at: null }).eq("room_id", roomId);
      return fail("There are no notes, and none of the resources could be read.", 422);
    }

    // Short ids keep the model from mangling UUIDs; they're mapped back below.
    const material: (ResourceMaterial & { resource: RoomResource })[] = read.map((r, i) => ({
      key: `r${i + 1}`,
      title: r.title,
      digest: digests.get(r.id)!,
      resource: r,
    }));
    const result = await summarizeRoom(notes, material);

    const byKey = new Map(material.map((m) => [m.key, m.resource]));
    const seen = new Set<string>();
    const summaryResources: SummaryResource[] = [];
    for (const { id, takeaway } of result.resources) {
      const r = byKey.get(id);
      if (!r || seen.has(r.id) || !takeaway.trim()) continue;
      seen.add(r.id);
      summaryResources.push({ id: r.id, title: r.title, url: r.url, takeaway: takeaway.trim() });
    }
    const points = result.points;

    const { data, error } = await supabase
      .from("room_summaries")
      .update({
        points,
        resources: summaryResources,
        unread,
        source_hash: summarySourceHash(notes, resources.map((r) => r.id)),
        created_username: user.user_metadata?.username ?? "Anonymous",
        created_at: new Date().toISOString(),
        started_at: null,
      })
      .eq("room_id", roomId)
      .select()
      .single();
    if (error) throw new Error(error.message);

    return Response.json({ summary: data as RoomSummary });
  } catch (error) {
    console.error("[summary] failed:", error);
    await supabase.from("room_summaries").update({ started_at: null }).eq("room_id", roomId);
    return fail(geminiErrorMessage(error), 502);
  }
}

/**
 * Reads the resources that have no saved digest yet, a few at a time, and
 * saves each success so it's read only once. Failures aren't saved, so they
 * are tried again next time.
 */
async function readNewResources(
  supabase: Awaited<ReturnType<typeof createClient>>,
  resources: RoomResource[],
  startedAt: number
) {
  const digests = new Map<string, string>();
  const unread: UnreadResource[] = [];
  const toRead: RoomResource[] = [];

  const markUnread = (r: RoomResource, reason: string) =>
    unread.push({ id: r.id, title: r.title, url: r.url, reason });

  for (const r of resources) {
    const reason = r.digest ? null : cannotReadReason(r);
    if (r.digest) digests.set(r.id, r.digest);
    else if (reason) markUnread(r, reason); // never sent to Gemini, so not counted
    else toRead.push(r);
  }

  const queue = toRead.slice(0, MAX_NEW_READS);
  for (const r of toRead.slice(MAX_NEW_READS)) {
    markUnread(r, "Too many new resources at once. It will be read next time.");
  }

  async function worker() {
    for (let r = queue.shift(); r; r = queue.shift()) {
      if (Date.now() - startedAt > READ_BUDGET_MS) {
        markUnread(r, "There wasn't time to read it. It will be read next time.");
        continue;
      }
      const result = await readResource(r);
      if (!result.ok) {
        markUnread(r, result.reason);
        continue;
      }
      digests.set(r.id, result.digest);
      const { error } = await supabase.from("resources").update({ digest: result.digest }).eq("id", r.id);
      if (error) console.error("[summary] saving digest failed:", error.message);
    }
  }
  await Promise.all(Array.from({ length: READ_CONCURRENCY }, worker));

  // Keep the order people see in the Resources tab.
  const order = new Map(resources.map((r, i) => [r.id, i]));
  unread.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  return { digests, unread };
}
