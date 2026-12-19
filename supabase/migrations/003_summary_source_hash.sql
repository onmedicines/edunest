-- Phase 3: a fingerprint of the notes and resources a summary was made from,
-- so the room can show when it's out of date. Re-run on every start.
alter table public.room_summaries add column if not exists source_hash text;
