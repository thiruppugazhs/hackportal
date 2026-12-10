-- Event Library: stores created event folders, snapshots, and supports atomic
-- switching between 'live' (active on portal) and 'completed' (archived inside folder).

begin;

create table if not exists public.event_library (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null,
  status text not null default 'live' check (status in ('live', 'completed')),
  settings jsonb not null default '{}'::jsonb,
  snapshot jsonb not null default '{}'::jsonb,
  stats jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists event_library_updated_idx
  on public.event_library (updated_at desc);

-- Guarantee at most one live event at any point in time.
create unique index if not exists event_library_single_live_idx
  on public.event_library (status) where status = 'live';

alter table public.event_library enable row level security;

drop policy if exists admin_all on public.event_library;
create policy admin_all on public.event_library
  for all to authenticated
  using (public.role_of() = 'admin')
  with check (public.role_of() = 'admin');

-- Helper: compute summary counts from current live tables.
create or replace function public.capture_live_event_stats()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'participants', (select count(*) from public.profiles where role = 'participant'),
    'judges', (select count(*) from public.profiles where role = 'judge'),
    'attendance_markers', (select count(*) from public.profiles where role = 'attendance'),
    'teams', (select count(*) from public.teams),
    'team_members', (select count(*) from public.team_members),
    'problems', (select count(*) from public.problem_statements),
    'problem_selections', (select count(*) from public.problem_selections),
    'rounds', (select count(*) from public.rounds),
    'submissions', (select count(*) from public.submissions where status = 'submitted'),
    'evaluations', (select count(*) from public.evaluations where submitted = true),
    'check_ins', (select count(*) from public.team_attendance),
    'feedbacks', (select count(*) from public.round_feedbacks),
    'announcements', (select count(*) from public.announcements),
    'support_tickets', (select count(*) from public.support_tickets),
    'payments_count', (select count(*) from public.registration_payments where paid_at is not null),
    'revenue_paise', coalesce((select sum(amount_paise) from public.registration_payments where paid_at is not null), 0)
  );
$$;

revoke execute on function public.capture_live_event_stats() from public, anon, authenticated;

-- Helper: capture every live event table into a single JSONB archive snapshot.
create or replace function public.capture_live_event_snapshot()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'version', 1,
    'captured_at', now(),
    'event_settings', coalesce((select to_jsonb(s) from public.event_settings s where s.id = true), '{}'::jsonb),
    'profiles', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from public.profiles p where p.role <> 'admin'), '[]'::jsonb),
    'problem_statements', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.problem_statements x), '[]'::jsonb),
    'rounds', coalesce((select jsonb_agg(to_jsonb(x) order by x.position, x.created_at) from public.rounds x), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(to_jsonb(x) order by x.number) from public.teams x), '[]'::jsonb),
    'team_members', coalesce((select jsonb_agg(to_jsonb(x)) from public.team_members x), '[]'::jsonb),
    'registration_payments', coalesce((select jsonb_agg(to_jsonb(x)) from public.registration_payments x), '[]'::jsonb),
    'registration_confirmation_emails', coalesce((select jsonb_agg(to_jsonb(x)) from public.registration_confirmation_emails x), '[]'::jsonb),
    'problem_selections', coalesce((select jsonb_agg(to_jsonb(x)) from public.problem_selections x), '[]'::jsonb),
    'round_teams', coalesce((select jsonb_agg(to_jsonb(x)) from public.round_teams x), '[]'::jsonb),
    'judge_assignments', coalesce((select jsonb_agg(to_jsonb(x)) from public.judge_assignments x), '[]'::jsonb),
    'team_attendance', coalesce((select jsonb_agg(to_jsonb(x)) from public.team_attendance x), '[]'::jsonb),
    'submissions', coalesce((select jsonb_agg(to_jsonb(x)) from public.submissions x), '[]'::jsonb),
    'submission_files', coalesce((select jsonb_agg(to_jsonb(x)) from public.submission_files x), '[]'::jsonb),
    'evaluations', coalesce((select jsonb_agg(to_jsonb(x)) from public.evaluations x), '[]'::jsonb),
    'score_overrides', coalesce((select jsonb_agg(to_jsonb(x)) from public.score_overrides x), '[]'::jsonb),
    'round_feedbacks', coalesce((select jsonb_agg(to_jsonb(x)) from public.round_feedbacks x), '[]'::jsonb),
    'leaderboard_publications', coalesce((select jsonb_agg(to_jsonb(x)) from public.leaderboard_publications x), '[]'::jsonb),
    'announcements', coalesce((select jsonb_agg(to_jsonb(x)) from public.announcements x), '[]'::jsonb),
    'support_tickets', coalesce((select jsonb_agg(to_jsonb(x)) from public.support_tickets x), '[]'::jsonb),
    'support_messages', coalesce((select jsonb_agg(to_jsonb(x)) from public.support_messages x), '[]'::jsonb),
    'audit_logs', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.audit_logs x), '[]'::jsonb),
    'portal_notifications', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.portal_notifications x), '[]'::jsonb),
    'notification_reads', coalesce((select jsonb_agg(to_jsonb(x)) from public.notification_reads x), '[]'::jsonb)
  );
$$;

revoke execute on function public.capture_live_event_snapshot() from public, anon, authenticated;

-- Helper: remove all active event records while preserving admin accounts and Storage objects.
create or replace function public.clear_live_event_data()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.notification_reads where true;
  delete from public.portal_notifications where true;
  delete from public.audit_logs where true;
  delete from public.support_messages where true;
  delete from public.support_tickets where true;
  delete from public.round_feedbacks where true;
  delete from public.evaluations where true;
  delete from public.score_overrides where true;
  delete from public.submission_files where true;
  delete from public.submissions where true;
  delete from public.team_attendance where true;
  delete from public.registration_confirmation_emails where true;
  delete from public.registration_payments where true;
  delete from public.problem_selections where true;
  delete from public.round_teams where true;
  delete from public.judge_assignments where true;
  delete from public.team_members where true;
  delete from public.teams where true;
  delete from public.problem_statements where true;
  delete from public.rounds where true;
  delete from public.leaderboard_publications where true;
  delete from public.announcements where true;
  delete from public.profiles where role <> 'admin';
end;
$$;

revoke execute on function public.clear_live_event_data() from public, anon, authenticated;

-- Helper: apply a settings JSON object to the singleton event_settings row.
create or replace function public.apply_event_settings_json(s jsonb, reset_gates boolean default false)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.event_settings
  set
    name = coalesce(nullif(s->>'name', ''), name),
    tagline = case when s ? 'tagline' then coalesce(s->>'tagline', '') else tagline end,
    description = case when s ? 'description' then coalesce(s->>'description', '') else description end,
    venue = case when s ? 'venue' then coalesce(s->>'venue', '') else venue end,
    event_date = case when s ? 'event_date' then (case when nullif(s->>'event_date', '') is not null then (s->>'event_date')::timestamptz else null end) else event_date end,
    email = case when s ? 'email' then coalesce(s->>'email', '') else email end,
    timezone = coalesce(nullif(s->>'timezone', ''), timezone, 'Asia/Kolkata'),
    registration_open = case when reset_gates then false when s ? 'registration_open' then coalesce((s->>'registration_open')::boolean, false) else registration_open end,
    registration_start = case when s ? 'registration_start' then (case when nullif(s->>'registration_start', '') is not null then (s->>'registration_start')::timestamptz else null end) else registration_start end,
    registration_end = case when s ? 'registration_end' then (case when nullif(s->>'registration_end', '') is not null then (s->>'registration_end')::timestamptz else null end) else registration_end end,
    min_team = greatest(1, coalesce((s->>'min_team')::int, min_team, 2)),
    max_team = greatest(greatest(1, coalesce((s->>'min_team')::int, min_team, 2)), coalesce((s->>'max_team')::int, max_team, 4)),
    individual_allowed = case when reset_gates then true when s ? 'individual_allowed' then coalesce((s->>'individual_allowed')::boolean, true) else individual_allowed end,
    team_allowed = case when reset_gates then true when s ? 'team_allowed' then coalesce((s->>'team_allowed')::boolean, true) else team_allowed end,
    approval_required = case when reset_gates then false when s ? 'approval_required' then coalesce((s->>'approval_required')::boolean, false) else approval_required end,
    allow_edit = case when reset_gates then false when s ? 'allow_edit' then coalesce((s->>'allow_edit')::boolean, false) else allow_edit end,
    selection_open = case when reset_gates then false when s ? 'selection_open' then coalesce((s->>'selection_open')::boolean, false) else selection_open end,
    allow_change = case when reset_gates then false when s ? 'allow_change' then coalesce((s->>'allow_change')::boolean, false) else allow_change end,
    countdown_ends_at = case when reset_gates then null when s ? 'countdown_ends_at' then (case when nullif(s->>'countdown_ends_at', '') is not null then (s->>'countdown_ends_at')::timestamptz else null end) else countdown_ends_at end,
    countdown_published = case when reset_gates then false when s ? 'countdown_published' then coalesce((s->>'countdown_published')::boolean, false) else countdown_published end,
    rules = case when s ? 'rules' then coalesce(s->>'rules', '') else rules end,
    prizes = case when s ? 'prizes' then coalesce(s->>'prizes', '') else prizes end,
    sponsors = case when s ? 'sponsors' then coalesce(s->>'sponsors', '') else sponsors end,
    timeline = case when s ? 'timeline' then coalesce(s->>'timeline', '') else timeline end,
    faq = case when s ? 'faq' then coalesce(s->>'faq', '') else faq end
  where id = true;
end;
$$;

revoke execute on function public.apply_event_settings_json(jsonb, boolean) from public, anon, authenticated;

-- Helper: restore every table from an archived JSONB snapshot in dependency order.
create or replace function public.restore_event_snapshot(payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  max_team_num bigint;
begin
  perform public.clear_live_event_data();

  if jsonb_typeof(payload->'event_settings') = 'object' and payload->'event_settings' <> '{}'::jsonb then
    perform public.apply_event_settings_json(payload->'event_settings', false);
  end if;

  -- Restore non-admin profiles whose auth.users record still exists.
  if jsonb_typeof(payload->'profiles') = 'array' then
    insert into public.profiles
    select r.*
    from jsonb_populate_recordset(null::public.profiles, payload->'profiles') r
    where r.role <> 'admin'
      and exists (select 1 from auth.users u where u.id = r.id)
    on conflict (id) do update set
      role = excluded.role,
      name = excluded.name,
      email = excluded.email,
      phone = excluded.phone,
      active = excluded.active,
      designation = excluded.designation,
      organization = excluded.organization,
      must_change_password = excluded.must_change_password,
      email_verified = excluded.email_verified,
      avatar_url = excluded.avatar_url,
      account_deleted_at = excluded.account_deleted_at,
      account_removal_pending = excluded.account_removal_pending,
      created_at = excluded.created_at;
  end if;

  if jsonb_typeof(payload->'problem_statements') = 'array' then
    insert into public.problem_statements
    select * from jsonb_populate_recordset(null::public.problem_statements, payload->'problem_statements')
    on conflict (id) do nothing;
  end if;

  if jsonb_typeof(payload->'rounds') = 'array' then
    insert into public.rounds
    select * from jsonb_populate_recordset(null::public.rounds, payload->'rounds')
    on conflict (id) do nothing;
  end if;

  -- Restore teams preserving original identity numbers (HACK-XXXX).
  if jsonb_typeof(payload->'teams') = 'array' then
    insert into public.teams overriding system value
    select r.*
    from jsonb_populate_recordset(null::public.teams, payload->'teams') r
    where exists (select 1 from public.profiles p where p.id = r.owner)
    on conflict (id) do nothing;
  end if;

  select max(number) into max_team_num from public.teams;
  if max_team_num is not null then
    perform setval(pg_get_serial_sequence('public.teams', 'number'), max_team_num, true);
  end if;

  if jsonb_typeof(payload->'team_members') = 'array' then
    insert into public.team_members
    select r.*
    from jsonb_populate_recordset(null::public.team_members, payload->'team_members') r
    where exists (select 1 from public.teams t where t.id = r.team_id)
    on conflict (id) do nothing;
  end if;

  if jsonb_typeof(payload->'registration_payments') = 'array' then
    insert into public.registration_payments
    select r.*
    from jsonb_populate_recordset(null::public.registration_payments, payload->'registration_payments') r
    where exists (select 1 from public.teams t where t.id = r.team_id)
    on conflict (team_id) do nothing;
  end if;

  if jsonb_typeof(payload->'problem_selections') = 'array' then
    insert into public.problem_selections
    select r.*
    from jsonb_populate_recordset(null::public.problem_selections, payload->'problem_selections') r
    where exists (select 1 from public.teams t where t.id = r.team_id)
      and exists (select 1 from public.problem_statements p where p.id = r.problem_id)
    on conflict (team_id) do nothing;
  end if;

  if jsonb_typeof(payload->'round_teams') = 'array' then
    insert into public.round_teams
    select r.*
    from jsonb_populate_recordset(null::public.round_teams, payload->'round_teams') r
    where exists (select 1 from public.rounds rd where rd.id = r.round_id)
      and exists (select 1 from public.teams t where t.id = r.team_id)
    on conflict (round_id, team_id) do nothing;
  end if;

  if jsonb_typeof(payload->'judge_assignments') = 'array' then
    insert into public.judge_assignments
    select r.*
    from jsonb_populate_recordset(null::public.judge_assignments, payload->'judge_assignments') r
    where exists (select 1 from public.rounds rd where rd.id = r.round_id)
      and exists (select 1 from public.profiles p where p.id = r.judge_id)
    on conflict (round_id, judge_id) do nothing;
  end if;

  if jsonb_typeof(payload->'team_attendance') = 'array' then
    insert into public.team_attendance
    select r.*
    from jsonb_populate_recordset(null::public.team_attendance, payload->'team_attendance') r
    where exists (select 1 from public.teams t where t.id = r.team_id)
      and (r.marked_by is null or exists (select 1 from public.profiles p where p.id = r.marked_by))
    on conflict (team_id) do nothing;
  end if;

  if jsonb_typeof(payload->'submissions') = 'array' then
    insert into public.submissions
    select r.*
    from jsonb_populate_recordset(null::public.submissions, payload->'submissions') r
    where exists (select 1 from public.rounds rd where rd.id = r.round_id)
      and exists (select 1 from public.teams t where t.id = r.team_id)
    on conflict (id) do nothing;
  end if;

  if jsonb_typeof(payload->'submission_files') = 'array' then
    insert into public.submission_files
    select r.*
    from jsonb_populate_recordset(null::public.submission_files, payload->'submission_files') r
    where exists (select 1 from public.submissions s where s.id = r.submission_id)
    on conflict (id) do nothing;
  end if;

  if jsonb_typeof(payload->'evaluations') = 'array' then
    insert into public.evaluations
    select r.*
    from jsonb_populate_recordset(null::public.evaluations, payload->'evaluations') r
    where exists (select 1 from public.round_teams rt where rt.round_id = r.round_id and rt.team_id = r.team_id)
      and exists (select 1 from public.judge_assignments ja where ja.round_id = r.round_id and ja.judge_id = r.judge_id)
    on conflict (id) do nothing;
  end if;

  if jsonb_typeof(payload->'score_overrides') = 'array' then
    insert into public.score_overrides
    select r.*
    from jsonb_populate_recordset(null::public.score_overrides, payload->'score_overrides') r
    where exists (select 1 from public.rounds rd where rd.id = r.round_id)
      and exists (select 1 from public.teams t where t.id = r.team_id)
      and (r.modified_by is null or exists (select 1 from public.profiles p where p.id = r.modified_by))
    on conflict (round_id, team_id) do nothing;
  end if;

  if jsonb_typeof(payload->'round_feedbacks') = 'array' then
    insert into public.round_feedbacks
    select r.*
    from jsonb_populate_recordset(null::public.round_feedbacks, payload->'round_feedbacks') r
    where exists (select 1 from public.rounds rd where rd.id = r.round_id)
      and exists (select 1 from public.teams t where t.id = r.team_id)
      and exists (select 1 from public.profiles p where p.id = r.submitted_by)
    on conflict (id) do nothing;
  end if;

  if jsonb_typeof(payload->'leaderboard_publications') = 'array' then
    insert into public.leaderboard_publications
    select * from jsonb_populate_recordset(null::public.leaderboard_publications, payload->'leaderboard_publications')
    on conflict (id) do nothing;
  end if;

  if jsonb_typeof(payload->'announcements') = 'array' then
    insert into public.announcements
    select * from jsonb_populate_recordset(null::public.announcements, payload->'announcements')
    on conflict (id) do nothing;
  end if;

  if jsonb_typeof(payload->'support_tickets') = 'array' then
    insert into public.support_tickets
    select r.*
    from jsonb_populate_recordset(null::public.support_tickets, payload->'support_tickets') r
    where exists (select 1 from public.profiles p where p.id = r.participant_id)
      and (r.team_id is null or exists (select 1 from public.teams t where t.id = r.team_id))
    on conflict (id) do nothing;
  end if;

  if jsonb_typeof(payload->'support_messages') = 'array' then
    insert into public.support_messages
    select r.*
    from jsonb_populate_recordset(null::public.support_messages, payload->'support_messages') r
    where exists (select 1 from public.support_tickets st where st.id = r.ticket_id)
      and exists (select 1 from public.profiles p where p.id = r.sender_id)
    on conflict (id) do nothing;
  end if;

  -- Clear trigger-generated side effects from bulk inserts above, then restore exact archived records.
  delete from public.registration_confirmation_emails where true;
  if jsonb_typeof(payload->'registration_confirmation_emails') = 'array' then
    insert into public.registration_confirmation_emails
    select r.*
    from jsonb_populate_recordset(null::public.registration_confirmation_emails, payload->'registration_confirmation_emails') r
    where exists (select 1 from public.teams t where t.id = r.team_id)
    on conflict (team_id) do nothing;
  end if;

  delete from public.audit_logs where true;
  if jsonb_typeof(payload->'audit_logs') = 'array' then
    insert into public.audit_logs
    select r.*
    from jsonb_populate_recordset(null::public.audit_logs, payload->'audit_logs') r
    where r.actor is null or exists (select 1 from public.profiles p where p.id = r.actor)
    on conflict (id) do nothing;
  end if;

  delete from public.notification_reads where true;
  delete from public.portal_notifications where true;
  if jsonb_typeof(payload->'portal_notifications') = 'array' then
    insert into public.portal_notifications
    select r.*
    from jsonb_populate_recordset(null::public.portal_notifications, payload->'portal_notifications') r
    where (r.recipient is null or exists (select 1 from public.profiles p where p.id = r.recipient))
      and (r.announcement_id is null or exists (select 1 from public.announcements a where a.id = r.announcement_id))
    on conflict (id) do nothing;
  end if;

  if jsonb_typeof(payload->'notification_reads') = 'array' then
    insert into public.notification_reads
    select r.*
    from jsonb_populate_recordset(null::public.notification_reads, payload->'notification_reads') r
    where exists (select 1 from public.portal_notifications n where n.id = r.notification_id)
      and exists (select 1 from public.profiles p where p.id = r.user_id)
    on conflict (notification_id, user_id) do nothing;
  end if;
end;
$$;

revoke execute on function public.restore_event_snapshot(jsonb) from public, anon, authenticated;

-- RPC 1: Create an event from Settings and bind/create its folder in Event Library.
create or replace function public.create_library_event(new_settings jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  event_name text;
  event_slug text;
  current_live public.event_library;
  new_id uuid;
  saved_settings jsonb;
begin
  event_name := trim(coalesce(new_settings->>'name', ''));
  if length(event_name) < 2 then
    raise exception 'Enter an event name (at least 2 characters).';
  end if;

  event_slug := lower(regexp_replace(event_name, '[^a-zA-Z0-9]+', '-', 'g'));
  event_slug := trim(both '-' from event_slug);
  if event_slug = '' then event_slug := 'event'; end if;

  select * into current_live
  from public.event_library
  where status = 'live'
  for update;

  if found then
    -- Updating the same currently live event name updates its settings in place.
    if lower(trim(current_live.name)) = lower(event_name) then
      perform public.apply_event_settings_json(new_settings, false);
      select to_jsonb(s) into saved_settings from public.event_settings s where s.id = true;
      update public.event_library
      set name = event_name,
          slug = event_slug,
          settings = saved_settings,
          stats = public.capture_live_event_stats(),
          updated_at = now()
      where id = current_live.id;
      return current_live.id;
    end if;

    -- Another event is live: archive it safely into its folder before launching the new event.
    update public.event_library
    set status = 'completed',
        settings = coalesce((select to_jsonb(s) from public.event_settings s where s.id = true), settings),
        snapshot = public.capture_live_event_snapshot(),
        stats = public.capture_live_event_stats(),
        archived_at = now(),
        updated_at = now()
    where id = current_live.id;

    perform public.clear_live_event_data();
    perform public.apply_event_settings_json(new_settings, true);
  else
    -- No event folder is currently live: apply settings (adopting any pre-existing live data into this new folder).
    perform public.apply_event_settings_json(new_settings, false);
  end if;

  select to_jsonb(s) into saved_settings from public.event_settings s where s.id = true;

  insert into public.event_library (name, slug, status, settings, snapshot, stats)
  values (
    event_name,
    event_slug,
    'live',
    saved_settings,
    '{}'::jsonb,
    public.capture_live_event_stats()
  )
  returning id into new_id;

  return new_id;
end;
$$;

revoke execute on function public.create_library_event(jsonb) from public, anon, authenticated;
grant execute on function public.create_library_event(jsonb) to service_role;

-- RPC 2: Toggle an Event Library folder between 'completed' (archived & cleared) and 'live' (restored).
create or replace function public.set_library_event_status(target_id uuid, target_status text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_row public.event_library;
  current_live public.event_library;
  live_snapshot jsonb;
  live_stats jsonb;
  live_settings jsonb;
begin
  if target_status not in ('live', 'completed') then
    raise exception 'Status must be live or completed.';
  end if;

  select * into target_row
  from public.event_library
  where id = target_id
  for update;

  if not found then
    raise exception 'Event folder not found.';
  end if;

  if target_row.status = target_status then
    return jsonb_build_object(
      'id', target_row.id,
      'status', target_row.status,
      'stats', case when target_row.status = 'live' then public.capture_live_event_stats() else target_row.stats end
    );
  end if;

  if target_status = 'completed' then
    -- Archive all live data into this folder and remove it from active modules.
    live_snapshot := public.capture_live_event_snapshot();
    live_stats := public.capture_live_event_stats();
    select to_jsonb(s) into live_settings from public.event_settings s where s.id = true;

    update public.event_library
    set status = 'completed',
        settings = coalesce(live_settings, settings),
        snapshot = live_snapshot,
        stats = live_stats,
        archived_at = now(),
        updated_at = now()
    where id = target_row.id;

    perform public.clear_live_event_data();

    -- Close public gates while no event is live.
    update public.event_settings
    set registration_open = false,
        selection_open = false,
        countdown_published = false
    where id = true;

    return jsonb_build_object(
      'id', target_row.id,
      'status', 'completed',
      'stats', live_stats
    );
  end if;

  -- target_status = 'live': archive any currently live event first so zero data is ever lost.
  select * into current_live
  from public.event_library
  where status = 'live' and id <> target_row.id
  for update;

  if found then
    update public.event_library
    set status = 'completed',
        settings = coalesce((select to_jsonb(s) from public.event_settings s where s.id = true), settings),
        snapshot = public.capture_live_event_snapshot(),
        stats = public.capture_live_event_stats(),
        archived_at = now(),
        updated_at = now()
    where id = current_live.id;
  end if;

  -- Restore this event folder's stored data back to all active portal modules.
  if jsonb_typeof(target_row.snapshot) = 'object' and target_row.snapshot <> '{}'::jsonb then
    perform public.restore_event_snapshot(target_row.snapshot);
  else
    perform public.clear_live_event_data();
    perform public.apply_event_settings_json(target_row.settings, false);
  end if;

  live_stats := public.capture_live_event_stats();

  update public.event_library
  set status = 'live',
      archived_at = null,
      stats = live_stats,
      updated_at = now()
  where id = target_row.id;

  return jsonb_build_object(
    'id', target_row.id,
    'status', 'live',
    'stats', live_stats
  );
end;
$$;

revoke execute on function public.set_library_event_status(uuid, text) from public, anon, authenticated;
grant execute on function public.set_library_event_status(uuid, text) to service_role;

-- Realtime topic notification for event_library changes.
drop trigger if exists workspace_notify on public.event_library;
create trigger workspace_notify
  after insert or update or delete on public.event_library
  for each statement execute function public.notify_workspace_update();

commit;
