-- Compulsory per-round participant feedback triggered when a judge submits evaluation marks.

create table if not exists public.round_feedbacks (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  submitted_by uuid not null references public.profiles(id) on delete cascade,
  problem_rating int not null check (problem_rating between 1 and 5),
  difficulty_level text not null check (difficulty_level in ('very_easy', 'easy', 'moderate', 'hard', 'very_hard')),
  judge_rating int not null check (judge_rating between 1 and 5),
  hackathon_rating int not null check (hackathon_rating between 1 and 5),
  platform_rating int not null check (platform_rating between 1 and 5),
  comments text not null default '',
  created_at timestamptz not null default now(),
  unique (round_id, team_id)
);

create index if not exists round_feedbacks_round_idx on public.round_feedbacks(round_id, created_at desc);
create index if not exists round_feedbacks_team_idx on public.round_feedbacks(team_id);

alter table public.round_feedbacks enable row level security;

drop policy if exists admin_all on public.round_feedbacks;
create policy admin_all on public.round_feedbacks
  for all to authenticated
  using (public.role_of() = 'admin')
  with check (public.role_of() = 'admin');

drop policy if exists feedback_own_read on public.round_feedbacks;
create policy feedback_own_read on public.round_feedbacks
  for select to authenticated
  using (public.owns_team(team_id));

-- Privacy-preserving lookup of evaluated rounds still awaiting compulsory feedback for the signed-in team.
create or replace function public.pending_team_feedbacks()
returns table(
  round_id uuid,
  round_name text,
  round_position int,
  team_id uuid,
  team_name text,
  evaluated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    r.id as round_id,
    r.name as round_name,
    r.position as round_position,
    t.id as team_id,
    t.name as team_name,
    max(e.updated_at) as evaluated_at
  from public.teams t
  join public.evaluations e on e.team_id = t.id and e.submitted = true
  join public.rounds r on r.id = e.round_id
  where t.owner = auth.uid()
    and t.status = 'approved'
    and not exists (
      select 1
      from public.round_feedbacks f
      where f.round_id = r.id and f.team_id = t.id
    )
  group by r.id, r.name, r.position, t.id, t.name
  order by r.position asc, max(e.updated_at) asc;
$$;

revoke execute on function public.pending_team_feedbacks() from public, anon;
grant execute on function public.pending_team_feedbacks() to authenticated;

-- Submit compulsory feedback for an evaluated round (once per team per round).
create or replace function public.submit_round_feedback(
  p_round_id uuid,
  p_problem_rating int,
  p_difficulty_level text,
  p_judge_rating int,
  p_hackathon_rating int,
  p_platform_rating int,
  p_comments text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team_id uuid;
  v_feedback_id uuid;
begin
  if public.role_of() is distinct from 'participant' then
    raise exception 'Participant required';
  end if;

  select id into v_team_id
  from public.teams
  where owner = auth.uid() and status = 'approved'
  limit 1;

  if v_team_id is null then
    raise exception 'Approved team required';
  end if;

  if not exists (
    select 1
    from public.evaluations e
    where e.round_id = p_round_id
      and e.team_id = v_team_id
      and e.submitted = true
  ) then
    raise exception 'Round has not been evaluated yet';
  end if;

  if p_problem_rating not between 1 and 5
     or p_judge_rating not between 1 and 5
     or p_hackathon_rating not between 1 and 5
     or p_platform_rating not between 1 and 5 then
    raise exception 'Ratings must be between 1 and 5';
  end if;

  if p_difficulty_level not in ('very_easy', 'easy', 'moderate', 'hard', 'very_hard') then
    raise exception 'Invalid difficulty level';
  end if;

  insert into public.round_feedbacks(
    round_id, team_id, submitted_by,
    problem_rating, difficulty_level, judge_rating, hackathon_rating, platform_rating, comments
  )
  values (
    p_round_id, v_team_id, auth.uid(),
    p_problem_rating, p_difficulty_level, p_judge_rating, p_hackathon_rating, p_platform_rating,
    left(coalesce(trim(p_comments), ''), 1000)
  )
  on conflict (round_id, team_id) do update
    set problem_rating = excluded.problem_rating,
        difficulty_level = excluded.difficulty_level,
        judge_rating = excluded.judge_rating,
        hackathon_rating = excluded.hackathon_rating,
        platform_rating = excluded.platform_rating,
        comments = excluded.comments
  returning id into v_feedback_id;

  return v_feedback_id;
end $$;

revoke execute on function public.submit_round_feedback(uuid, int, text, int, int, int, text) from public, anon;
grant execute on function public.submit_round_feedback(uuid, int, text, int, int, int, text) to authenticated;

-- Update workspace_snapshot to include round_feedbacks.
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
    'profiles','team_attendance','round_feedbacks'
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

-- Realtime invalidation topic for round_feedbacks.
insert into public.workspace_updates(topic) values ('round_feedbacks') on conflict do nothing;
drop trigger if exists workspace_notify on public.round_feedbacks;
create trigger workspace_notify
  after insert or update or delete on public.round_feedbacks
  for each statement execute function public.notify_workspace_update();
