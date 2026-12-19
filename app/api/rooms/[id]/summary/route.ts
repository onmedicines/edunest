import { createClient } from "@/lib/supabase/server";
import { geminiErrorMessage, summarizeRoom } from "@/lib/gemini";
import type { RoomSummary } from "@/types/database";

// A route handler rather than a server action: Next.js runs a client's server
// actions one at a time, so a slow summary would hold up chat and note saves.
export const maxDuration = 300;

const COOLDOWN_MS = 60_000;
// If a run dies without cleaning up, another may start after this long.
const RUN_EXPIRY_MS = maxDuration * 1000;
const MAX_NOTES_CHARS = 200_000;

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

  const notes = (note?.content ?? "").trim();
  if (!notes) return fail("There are no notes to summarize yet.", 400);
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
    const points = await summarizeRoom(notes);

    const { data, error } = await supabase
      .from("room_summaries")
      .update({
        points,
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
