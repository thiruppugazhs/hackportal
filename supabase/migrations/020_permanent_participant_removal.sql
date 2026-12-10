begin;

alter table public.teams add column removal_pending boolean not null default false;
alter table public.profiles add column account_removal_pending boolean not null default false;

create or replace function public.owns_team(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.role_of() = 'participant' and exists (
    select 1 from public.teams where id = t and owner = auth.uid() and not removal_pending
  )
$$;

-- Serialize attachment uploads with removal. Existing upload policies still check round eligibility.
create function public.team_can_receive_upload(submission_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.teams t join public.submissions s on s.team_id = t.id
  where s.id::text = submission_id and t.owner = auth.uid() and not t.removal_pending
  for share of t;
  return found;
end;
$$;
revoke execute on function public.team_can_receive_upload(text) from public, anon;
grant execute on function public.team_can_receive_upload(text) to authenticated;
create policy submission_upload_during_removal on storage.objects as restrictive
  for insert to authenticated with check (
    bucket_id <> 'submissions' or public.team_can_receive_upload((storage.foldername(name))[2])
  );

create function public.without_leaderboard_team(items jsonb, team uuid) returns jsonb
language sql immutable strict set search_path = '' as $$
  select case when jsonb_typeof(items) = 'array' then coalesce((
    select jsonb_agg(entry order by position)
    from jsonb_array_elements(items) with ordinality as row(entry, position)
    where (entry->>'id') is distinct from team::text and entry is distinct from to_jsonb(team::text)
  ), '[]'::jsonb) else items end
$$;
revoke execute on function public.without_leaderboard_team(jsonb, uuid) from public, anon, authenticated;

create function public.without_leaderboard_snapshot_team(snapshot jsonb, team uuid) returns jsonb
language plpgsql immutable strict set search_path = '' as $$
declare
  location text[];
begin
  if jsonb_typeof(snapshot) = 'array' then return public.without_leaderboard_team(snapshot, team); end if;
  foreach location slice 1 in array array[
    array['entries', null], array['podiumEntries', null],
    array['podiumVisibility', 'teamIds'], array['scoreboardVisibility', 'teamIds']
  ] loop
    location := array_remove(location, null);
    if jsonb_typeof(snapshot #> location) = 'array' then
      snapshot := jsonb_set(snapshot, location, public.without_leaderboard_team(snapshot #> location, team));
    end if;
  end loop;
  return snapshot;
end;
$$;
revoke execute on function public.without_leaderboard_snapshot_team(jsonb, uuid) from public, anon, authenticated;

-- Each call either returns files for Storage API deletion or permanently removes the records.
create function public.purge_portal_records(target_id uuid, delete_account boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  person public.profiles;
  registration public.teams;
  objects jsonb;
  related_ids text[];
begin
  if delete_account then
    perform 1 from auth.users where id = target_id for update;
    select * into person from public.profiles where id = target_id for update;
    if not found then return '{"done":true}'::jsonb; end if;
    if person.role <> 'participant' then raise exception 'Participant account required'; end if;
    select * into registration from public.teams where owner = person.id for update;
  else
    select * into registration from public.teams where id = target_id for update;
    if not found then return '{"done":true}'::jsonb; end if;
  end if;

  select jsonb_agg(to_jsonb(file)) into objects from (
    select o.bucket_id, o.name from storage.objects o
    where (delete_account and o.owner_id = person.id::text)
       or (o.bucket_id = 'submissions' and (delete_account and split_part(o.name, '/', 1) = person.id::text
         or exists (select 1 from public.submissions s
                    where s.team_id = registration.id and s.id::text = split_part(o.name, '/', 2))))
    order by o.bucket_id, o.name limit 200
  ) file;

  if objects is not null then
    if delete_account then
      update public.profiles set active = false, account_removal_pending = true
      where id = person.id and not account_removal_pending;
    end if;
    update public.teams set removal_pending = true where id = registration.id and not removal_pending;
    return jsonb_build_object('files', objects);
  end if;

  if registration.id is not null then
    select array_agg(id) into related_ids from (
      select registration.id::text as id
      union all select s.id::text from public.submissions s where s.team_id = registration.id
      union all select f.id::text from public.submission_files f join public.submissions s on s.id = f.submission_id where s.team_id = registration.id
      union all select e.id::text from public.evaluations e where e.team_id = registration.id
      union all select st.id::text from public.support_tickets st where st.team_id = registration.id
    ) ids;

    delete from public.audit_logs where details->>'id' = any(related_ids);
    delete from public.portal_notifications
    where recipient = registration.owner and kind = 'activity'
      and created_at >= registration.created_at
      and title in ('Registration received', 'Registration updated', 'Submission received',
        'Problem selection confirmed', 'Round eligibility updated', 'Round updated', 'Attendance confirmed');
    delete from public.support_tickets where team_id = registration.id;
    delete from public.evaluations where team_id = registration.id;
    delete from public.score_overrides where team_id = registration.id;
    delete from public.submissions where team_id = registration.id;
    delete from public.registration_payments where team_id = registration.id;
    delete from public.teams where id = registration.id;

    -- Keep published results for other teams and remove this team's identity from each snapshot.
    update public.leaderboard_publications p
    set entries = public.without_leaderboard_snapshot_team(p.entries, registration.id)
    where strpos(p.entries::text, registration.id::text) > 0;
  end if;

  if delete_account then
    delete from public.audit_logs where actor = person.id or details->>'id' = person.id::text;
    delete from public.team_members where lower(email) = lower(person.email);
    delete from public.email_challenges where email = lower(person.email) or split_part(target, ':', 1) = person.id::text;
    delete from auth.audit_log_entries where payload->>'actor_id' = person.id::text or payload#>>'{traits,user_id}' = person.id::text;
    delete from auth.users where id = person.id;
  end if;

  return '{"done":true}'::jsonb;
end;
$$;
revoke execute on function public.purge_portal_records(uuid, boolean) from public, anon, authenticated;
grant execute on function public.purge_portal_records(uuid, boolean) to service_role;

commit;
