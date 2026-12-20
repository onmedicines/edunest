export const dynamic = "force-dynamic";

import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { RoomShell } from "./_components/RoomShell";
import type { Message, Note, Resource, RoomState, RoomSummary, Todo, Room } from "@/types/database";

// Must await params in Next.js 16
export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Fetch room info
  const { data: room } = await supabase
    .from("rooms")
    .select("*")
    .eq("id", id)
    .single();

  if (!room) notFound();

  // Track membership — fires concurrently with the data fetches below
  const membershipUpsert = supabase.from("room_members").upsert(
    { room_id: id, user_id: user.id, last_visited_at: new Date().toISOString() },
    { onConflict: "room_id,user_id" }
  );

  // Fetch initial data in parallel
  const [
    { data: messagesData },
    { data: notesData },
    { data: resourcesData },
    { data: roomStateData },
    { data: todosData },
    { data: summaryData },
  ] = await Promise.all([
    supabase
      .from("messages")
      .select("*")
      .eq("room_id", id)
      // The newest 50, reversed below so the chat reads oldest to newest.
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("notes").select("*").eq("room_id", id).single(),
    supabase
      .from("resources")
      // Not the digest: it's only for the server's summaries.
      .select("id, room_id, url, title, resource_type, added_by, added_username, added_at")
      .eq("room_id", id)
      .order("added_at", { ascending: true })
      .limit(100),
    supabase.from("room_state").select("*").eq("room_id", id).single(),
    supabase
      .from("todos")
      .select("*")
      .eq("room_id", id)
      .order("created_at", { ascending: true }),
    // The row exists from the first attempt; created_at means one was saved.
    supabase
      .from("room_summaries")
      .select("*")
      .eq("room_id", id)
      .not("created_at", "is", null)
      .maybeSingle(),
  ]);

  await membershipUpsert;

  const initialState = {
    messages: ((messagesData as Message[] | null) ?? []).reverse(),
    notes: (notesData as Note | null)?.content ?? "",
    summary: (summaryData as RoomSummary | null) ?? null,
    resources: (resourcesData as Resource[]) ?? [],
    todos: (todosData as Todo[]) ?? [],
    timerState: roomStateData
      ? {
          startedAt: (roomStateData as RoomState).timer_started_at,
          duration: (roomStateData as RoomState).timer_duration ?? 1500,
          isRunning: (roomStateData as RoomState).timer_is_running ?? false,
          remainingAtPause: (roomStateData as RoomState).timer_remaining ?? 1500,
        }
      : { startedAt: null, duration: 1500, isRunning: false, remainingAtPause: 1500 },
    videoState: roomStateData
      ? {
          videoId: (roomStateData as RoomState).video_id ?? null,
          isPlaying: (roomStateData as RoomState).video_is_playing ?? false,
          currentTime: (roomStateData as RoomState).video_time ?? 0,
        }
      : { videoId: null, isPlaying: false, currentTime: 0 },
  };

  const currentUser = {
    id: user.id,
    username: user.user_metadata?.username ?? "Anonymous",
    avatarUrl: user.user_metadata?.avatar_url ?? null,
  };

  return (
    <RoomShell
      room={room as Room}
      currentUser={currentUser}
      initialState={initialState}
    />
  );
}
