-- One AI summary per room. Applied automatically by scripts/migrate.mjs, which
-- re-runs every file here on each start, so every statement must be repeatable.
create table if not exists public.room_summaries (
  room_id          uuid primary key references public.rooms(id) on delete cascade,
  points           jsonb not null default '[]'::jsonb,
  created_username text not null default '',
  created_at       timestamptz, -- null until the first summary is saved
  started_at       timestamptz  -- set while a summary is being made
);

alter table public.room_summaries enable row level security;
grant select, insert, update on public.room_summaries to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'room_summaries' and policyname = 'room_summaries_select') then
    create policy "room_summaries_select" on public.room_summaries
      for select to authenticated using (true);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'room_summaries' and policyname = 'room_summaries_insert') then
    create policy "room_summaries_insert" on public.room_summaries
      for insert to authenticated with check (
        exists (select 1 from public.room_members m where m.room_id = room_summaries.room_id and m.user_id = auth.uid())
      );
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'room_summaries' and policyname = 'room_summaries_update') then
    create policy "room_summaries_update" on public.room_summaries
      for update to authenticated using (
        exists (select 1 from public.room_members m where m.room_id = room_summaries.room_id and m.user_id = auth.uid())
      );
  end if;
end $$;
