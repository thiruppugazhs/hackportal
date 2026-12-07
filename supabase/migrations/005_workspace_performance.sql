-- Batch the module's existing RLS-scoped queries into a single database round trip.
-- SECURITY INVOKER is intentional: each query uses the requesting user's existing permissions.
create or replace function public.workspace_snapshot(requested text[], include_problem_counts boolean default false)
returns jsonb language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare
  allowed constant text[] := array['event_settings','teams','team_members','problem_statements','problem_selections','rounds','round_teams','judge_assignments','submissions','submission_files','evaluations','score_overrides','leaderboard_publications','announcements','profiles'];
  t text;
  result jsonb := '{}'::jsonb;
  rows jsonb;
  counts jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or public.role_of() is null then raise exception 'Not authorized' using errcode='42501'; end if;
  if requested is null or cardinality(requested)>cardinality(allowed) then raise exception 'Invalid module request'; end if;
  foreach t in array requested loop
    if t is null or not (t=any(allowed)) then raise exception 'Invalid module table'; end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from (select * from public.%I limit 1000) r',t) into rows;
    result := result || jsonb_build_object(t,rows);
  end loop;
  if include_problem_counts then
    select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) into counts from public.problem_counts() c;
  end if;
  return jsonb_build_object('tables',result,'problem_counts',counts);
end $$;
revoke execute on function public.workspace_snapshot(text[],boolean) from public,anon;
grant execute on function public.workspace_snapshot(text[],boolean) to authenticated;
