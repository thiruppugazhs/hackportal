-- Publish only lightweight invalidation notices, never private records or unpublished content.
create table if not exists public.workspace_updates (
  topic text primary key,
  revision bigint not null default 0,
  changed_at timestamptz not null default now()
);
alter table public.workspace_updates enable row level security;
revoke all on public.workspace_updates from anon,authenticated;
grant select on public.workspace_updates to authenticated;
drop policy if exists workspace_updates_read on public.workspace_updates;
create policy workspace_updates_read on public.workspace_updates for select to authenticated using(public.role_of() is not null);

create or replace function public.notify_workspace_update() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  insert into public.workspace_updates(topic,revision,changed_at) values(TG_TABLE_NAME,1,clock_timestamp())
  on conflict(topic) do update set revision=workspace_updates.revision+1,changed_at=excluded.changed_at;
  return null;
end $$;
revoke execute on function public.notify_workspace_update() from public,anon,authenticated;

do $$ declare t text; begin
  foreach t in array array['event_settings','profiles','teams','team_members','problem_statements','problem_selections','rounds','round_teams','judge_assignments','submissions','submission_files','evaluations','score_overrides','leaderboard_publications','announcements'] loop
    insert into public.workspace_updates(topic) values(t) on conflict do nothing;
    execute format('drop trigger if exists workspace_notify on public.%I',t);
    execute format('create trigger workspace_notify after insert or update or delete on public.%I for each statement execute function public.notify_workspace_update()',t);
  end loop;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='workspace_updates') then
    alter publication supabase_realtime add table public.workspace_updates;
  end if;
end $$;
