-- 1. Admin profile picture support (profiles.avatar_url + public avatars storage bucket)
alter table public.profiles
  add column if not exists avatar_url text;

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

drop policy if exists avatar_public_read on storage.objects;
create policy avatar_public_read on storage.objects
  for select
  using (bucket_id = 'avatars');

drop policy if exists avatar_admin_write on storage.objects;
create policy avatar_admin_write on storage.objects
  for all to authenticated
  using (bucket_id = 'avatars' and public.role_of() = 'admin' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and public.role_of() = 'admin' and (storage.foldername(name))[1] = auth.uid()::text);

-- 2. Participant-to-Admin Support Tickets & Messages
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  subject text not null check (char_length(trim(subject)) between 3 and 160),
  category text not null default 'general' check (category in ('general', 'registration', 'problem', 'submission', 'technical', 'judging')),
  status text not null default 'open' check (status in ('open', 'replied', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_tickets_participant_idx on public.support_tickets(participant_id, updated_at desc);
create index if not exists support_tickets_status_idx on public.support_tickets(status, updated_at desc);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  sender_role text not null check (sender_role in ('participant', 'admin')),
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists support_messages_ticket_idx on public.support_messages(ticket_id, created_at asc);

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;

drop policy if exists admin_all on public.support_tickets;
create policy admin_all on public.support_tickets
  for all to authenticated
  using (public.role_of() = 'admin')
  with check (public.role_of() = 'admin');

drop policy if exists ticket_own_read on public.support_tickets;
create policy ticket_own_read on public.support_tickets
  for select to authenticated
  using (participant_id = auth.uid());

drop policy if exists admin_all on public.support_messages;
create policy admin_all on public.support_messages
  for all to authenticated
  using (public.role_of() = 'admin')
  with check (public.role_of() = 'admin');

drop policy if exists message_own_read on public.support_messages;
create policy message_own_read on public.support_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and t.participant_id = auth.uid()
    )
  );

-- 3. Update workspace_snapshot to include support_tickets and support_messages.
create or replace function public.workspace_snapshot(requested text[], include_problem_counts boolean default false)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  allowed constant text[] := array[
    'event_settings','teams','team_members','problem_statements','problem_selections',
    'rounds','round_teams','judge_assignments','submissions','submission_files',
    'evaluations','score_overrides','leaderboard_publications','announcements',
    'profiles','team_attendance','round_feedbacks','support_tickets','support_messages'
  ];
  t text;
  result jsonb := '{}'::jsonb;
  rows jsonb;
  counts jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or public.role_of() is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if requested is null or cardinality(requested) > cardinality(allowed) then
    raise exception 'Invalid module request';
  end if;
  foreach t in array requested loop
    if t is null or not (t = any(allowed)) then
      raise exception 'Invalid module table';
    end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from (select * from public.%I limit 1000) r', t) into rows;
    result := result || jsonb_build_object(t, rows);
  end loop;
  if include_problem_counts then
    select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) into counts from public.problem_counts() c;
  end if;
  return jsonb_build_object('tables', result, 'problem_counts', counts);
end $$;

-- 4. Realtime invalidation topics & notifications for support messages.
insert into public.workspace_updates(topic) values ('support_tickets'), ('support_messages') on conflict do nothing;

drop trigger if exists workspace_notify on public.support_tickets;
create trigger workspace_notify
  after insert or update or delete on public.support_tickets
  for each statement execute function public.notify_workspace_update();

drop trigger if exists workspace_notify on public.support_messages;
create trigger workspace_notify
  after insert or update or delete on public.support_messages
  for each statement execute function public.notify_workspace_update();

create or replace function public.notify_support_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ticket public.support_tickets;
begin
  select * into v_ticket from public.support_tickets where id = new.ticket_id;
  if v_ticket.id is null then
    return new;
  end if;
  if new.sender_role = 'participant' then
    perform public.emit_portal_notification(
      null,
      'admin',
      'activity',
      'New support message',
      left(v_ticket.subject || ': ' || new.body, 180),
      'support'
    );
  elsif new.sender_role = 'admin' then
    perform public.emit_portal_notification(
      v_ticket.participant_id,
      null,
      'activity',
      'Admin replied to your support request',
      left(v_ticket.subject || ': ' || new.body, 180),
      'support'
    );
  end if;
  return new;
end $$;

revoke execute on function public.notify_support_message() from public, anon, authenticated;

drop trigger if exists support_message_notify on public.support_messages;
create trigger support_message_notify
  after insert on public.support_messages
  for each row execute function public.notify_support_message();
