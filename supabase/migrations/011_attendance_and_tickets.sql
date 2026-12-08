begin;

-- 1. Extend role constraints to support the new 'attendance' (Attendance Marker) role.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'judge', 'participant', 'attendance'));

alter table public.audit_logs drop constraint if exists audit_logs_actor_role_check;
alter table public.audit_logs add constraint audit_logs_actor_role_check
  check (actor_role in ('admin', 'judge', 'participant', 'attendance'));

-- 2. Team attendance table: records teams checked in at the reception desk via QR ticket.
create table if not exists public.team_attendance (
  team_id uuid primary key references public.teams(id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  marked_by uuid references public.profiles(id) on delete set null
);

alter table public.team_attendance enable row level security;

drop policy if exists admin_all on public.team_attendance;
create policy admin_all on public.team_attendance
  for all to authenticated
  using (public.role_of() = 'admin')
  with check (public.role_of() = 'admin');

drop policy if exists attendance_marker_read on public.team_attendance;
create policy attendance_marker_read on public.team_attendance
  for select to authenticated
  using (public.role_of() = 'attendance');

drop policy if exists attendance_marker_insert on public.team_attendance;
create policy attendance_marker_insert on public.team_attendance
  for insert to authenticated
  with check (
    public.role_of() = 'attendance'
    and marked_by = auth.uid()
    and exists (select 1 from public.teams t where t.id = team_id and t.status = 'approved')
  );

drop policy if exists attendance_participant_read on public.team_attendance;
create policy attendance_participant_read on public.team_attendance
  for select to authenticated
  using (public.owns_team(team_id));

drop policy if exists attendance_judge_read on public.team_attendance;
create policy attendance_judge_read on public.team_attendance
  for select to authenticated
  using (public.judges_team(team_id));

-- 3. Read policies so Attendance Markers can inspect registered teams and check-in staff names.
drop policy if exists attendance_teams_read on public.teams;
create policy attendance_teams_read on public.teams
  for select to authenticated
  using (public.role_of() = 'attendance');

drop policy if exists attendance_members_read on public.team_members;
create policy attendance_members_read on public.team_members
  for select to authenticated
  using (public.role_of() = 'attendance');

drop policy if exists attendance_selections_read on public.problem_selections;
create policy attendance_selections_read on public.problem_selections
  for select to authenticated
  using (public.role_of() = 'attendance');

drop policy if exists attendance_problems_read on public.problem_statements;
create policy attendance_problems_read on public.problem_statements
  for select to authenticated
  using (public.role_of() = 'attendance');

drop policy if exists attendance_profiles_read on public.profiles;
create policy attendance_profiles_read on public.profiles
  for select to authenticated
  using (public.role_of() = 'attendance' and role in ('admin', 'attendance'));

-- 4. Helper & participation enforcement: teams must have attendance marked before participating.
create or replace function public.is_team_checked_in(t uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(select 1 from public.team_attendance where team_id = t)
$$;

create or replace function public.select_problem_verified(u uuid, p uuid, d text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  t uuid;
  previous uuid;
  cap int;
  s event_settings;
  e text;
begin
  select lower(email) into e from profiles where id = u and role = 'participant' and active and email_verified;
  if e is null then return 'Verified participant account required'; end if;
  select * into s from event_settings where id = true for share;
  if not found or not s.selection_open then return 'Problem selection is closed'; end if;
  select id into t from teams where owner = u and status = 'approved' for update;
  if t is null then return 'Approved registration required'; end if;
  if not public.is_team_checked_in(t) then return 'Attendance check-in at the reception desk is required before participating.'; end if;
  select problem_id into previous from problem_selections where team_id = t;
  if previous = p then return 'Problem already selected'; end if;
  if previous is not null and not s.allow_change then return 'Changes are disabled'; end if;
  select capacity into cap from problem_statements where id = p and published for update;
  if cap is null then return 'Problem unavailable'; end if;
  if (select count(*) from problem_selections where problem_id = p) >= cap then return 'Problem is full'; end if;
  if not consume_email_challenge(e, 'selection', u::text || ':' || p::text, d) then return 'Invalid or expired verification code'; end if;
  insert into problem_selections(team_id, problem_id, created_at)
  values (t, p, now())
  on conflict (team_id) do update set problem_id = excluded.problem_id, created_at = now();
  return 'ok';
end $$;

create or replace function public.save_submission(
  r uuid,
  project_title text,
  project_description text,
  urls text,
  final boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  t uuid;
  sid uuid;
begin
  select id into t from teams where owner = auth.uid() and status = 'approved';
  if role_of() is distinct from 'participant'
    or t is null
    or not public.is_team_checked_in(t)
    or not eligible(r, t)
    or not exists (
      select 1 from rounds
      where id = r and published and submissions_open and now() between starts_at and deadline and not completed
    )
  then
    raise exception 'Submissions unavailable or attendance check-in required';
  end if;
  insert into submissions(round_id, team_id, title, description, links, status)
  values (r, t, project_title, project_description, urls, case when final then 'submitted' else 'draft' end)
  on conflict (round_id, team_id) do update
    set title = excluded.title,
        description = excluded.description,
        links = excluded.links,
        status = excluded.status,
        updated_at = now()
  returning id into sid;
  return sid;
end $$;

create or replace function public.attach_file(
  sid uuid,
  filepath text,
  filename text,
  bytes bigint,
  content_type text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r rounds;
  t uuid;
  ext text;
begin
  select s.team_id into t from submissions s where s.id = sid for update;
  if not owns_team(t) or role_of() is distinct from 'participant' or not public.is_team_checked_in(t) then
    raise exception 'Not authorized';
  end if;
  select x.* into r from rounds x join submissions s on s.round_id = x.id where s.id = sid;
  ext := lower(regexp_replace(filename, '^.*\.', ''));
  if not r.published or not r.submissions_open or now() not between r.starts_at and r.deadline or r.completed
    or bytes <= 0 or bytes > r.max_mb::bigint * 1048576
    or not ext = any(r.formats)
    or (select count(*) from submission_files where submission_id = sid) >= r.max_files
  then
    raise exception 'Attachment invalid';
  end if;
  if filepath not like auth.uid()::text || '/' || sid::text || '/%'
    or not exists (
      select 1 from storage.objects
      where bucket_id = 'submissions'
        and name = filepath
        and (metadata->>'size')::bigint = bytes
        and metadata->>'mimetype' = content_type
    )
  then
    raise exception 'Invalid uploaded object';
  end if;
  insert into submission_files(submission_id, path, name, size_bytes, mime)
  values (sid, filepath, filename, bytes, content_type);
end $$;

-- 5. Update workspace_snapshot to include team_attendance.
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
    'profiles','team_attendance'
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

-- 6. Real-time invalidation topic & check-in notification for team_attendance.
insert into public.workspace_updates(topic) values ('team_attendance') on conflict do nothing;
drop trigger if exists workspace_notify on public.team_attendance;
create trigger workspace_notify
  after insert or update or delete on public.team_attendance
  for each statement execute function public.notify_workspace_update();

create or replace function public.notify_team_attendance()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  leader uuid;
begin
  select owner into leader from public.teams where id = new.team_id;
  if leader is not null then
    perform public.emit_portal_notification(
      leader,
      null,
      'activity',
      'Attendance marked',
      'You are checked in for the event and can now participate.',
      'dashboard'
    );
  end if;
  return new;
end $$;
revoke execute on function public.notify_team_attendance() from public, anon, authenticated;

drop trigger if exists team_attendance_notify on public.team_attendance;
create trigger team_attendance_notify
  after insert on public.team_attendance
  for each row execute function public.notify_team_attendance();

commit;
