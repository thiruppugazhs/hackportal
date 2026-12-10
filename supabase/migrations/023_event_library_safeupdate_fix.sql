-- Fix Supabase pg_safeupdate requirement ("DELETE requires a WHERE clause")
-- in Event Library archive and restore functions.

begin;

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

-- Also prevent accidental DELETE on event_library from client RLS (only SELECT/INSERT/UPDATE allowed).
drop policy if exists admin_all on public.event_library;
drop policy if exists admin_select on public.event_library;
drop policy if exists admin_insert on public.event_library;
drop policy if exists admin_update on public.event_library;

create policy admin_select on public.event_library
  for select to authenticated using (public.role_of() = 'admin');
create policy admin_insert on public.event_library
  for insert to authenticated with check (public.role_of() = 'admin');
create policy admin_update on public.event_library
  for update to authenticated using (public.role_of() = 'admin') with check (public.role_of() = 'admin');

commit;
