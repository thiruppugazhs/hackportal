-- Per-round judge limit: caps how many assigned judges can evaluate each team in a round.
-- NULL means all assigned judges can evaluate each team (default behavior).

alter table public.rounds
  add column if not exists judge_limit int check (judge_limit is null or judge_limit > 0);

-- Privacy-preserving count of submitted evaluations per (round, team) for assigned judges and admins.
-- Judges never see other judges' marks, remarks, or identities.
create or replace function public.round_evaluation_counts()
returns table(round_id uuid, team_id uuid, submitted_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select e.round_id, e.team_id, count(*)::bigint as submitted_count
  from public.evaluations e
  where e.submitted = true
    and (public.role_of() = 'admin' or public.judges_round(e.round_id))
  group by e.round_id, e.team_id;
$$;

revoke execute on function public.round_evaluation_counts() from public, anon;
grant execute on function public.round_evaluation_counts() to authenticated;

-- Atomically enforce rounds.judge_limit when saving/submitting an evaluation.
create or replace function public.save_evaluation(r uuid, t uuid, m numeric, feedback text, final boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  mx numeric;
  jlimit int;
  already_submitted boolean := false;
  other_submitted int := 0;
begin
  if not public.judges_round(r) or not public.eligible(r, t) then
    raise exception 'Not assigned';
  end if;

  -- Lock the eligible (round, team) pair so concurrent judge submissions cannot exceed judge_limit.
  perform 1 from public.round_teams where round_id = r and team_id = t for update;

  select max_marks, judge_limit
  into mx, jlimit
  from public.rounds
  where id = r and evaluation_open and not completed
  for share;

  if mx is null or m < 0 or m > mx then
    raise exception 'Evaluation closed or invalid score';
  end if;

  if not exists(
    select 1 from public.submissions
    where round_id = r and team_id = t and status = 'submitted'
  ) then
    raise exception 'Submission required';
  end if;

  select coalesce(submitted, false)
  into already_submitted
  from public.evaluations
  where round_id = r and team_id = t and judge_id = auth.uid();

  if jlimit is not null and not already_submitted then
    select count(*)
    into other_submitted
    from public.evaluations
    where round_id = r
      and team_id = t
      and submitted = true
      and judge_id <> auth.uid();

    if other_submitted >= jlimit then
      raise exception 'Judge limit reached';
    end if;
  end if;

  insert into public.evaluations(round_id, team_id, judge_id, marks, remarks, submitted)
  values(r, t, auth.uid(), m, feedback, final)
  on conflict(round_id, team_id, judge_id) do update
    set marks = excluded.marks,
        remarks = excluded.remarks,
        submitted = excluded.submitted,
        updated_at = now();
end $$;

revoke execute on function public.save_evaluation(uuid, uuid, numeric, text, boolean) from public, anon;
grant execute on function public.save_evaluation(uuid, uuid, numeric, text, boolean) to authenticated;
