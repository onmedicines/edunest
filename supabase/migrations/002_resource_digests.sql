-- Phase 2: summaries also read the room's resources. Re-run on every start, so
-- every statement must be repeatable.

-- What Gemini read from each resource, saved so it is read only once. Links
-- never change after they're added, so a saved digest stays correct.
alter table public.resources add column if not exists digest text;

-- Room members may fill in the digest, and nothing else on a resource.
revoke update on public.resources from authenticated;
grant update (digest) on public.resources to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'resources' and policyname = 'resources_update_digest') then
    create policy "resources_update_digest" on public.resources
      for update to authenticated using (
        exists (select 1 from public.room_members m where m.room_id = resources.room_id and m.user_id = auth.uid())
      );
  end if;
end $$;

-- What the summary took from each resource, and what it couldn't read.
alter table public.room_summaries add column if not exists resources jsonb not null default '[]'::jsonb;
alter table public.room_summaries add column if not exists unread jsonb not null default '[]'::jsonb;
