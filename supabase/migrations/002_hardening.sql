-- Apply after the initial schema.
create or replace function owns_team(t uuid) returns boolean language sql stable security definer set search_path=public as $$ select role_of()='participant' and exists(select 1 from teams where id=t and owner=auth.uid()) $$;
create or replace function sees_round(r uuid) returns boolean language sql stable security definer set search_path=public as $$ select role_of()='participant' and exists(select 1 from rounds x join round_teams rt on rt.round_id=x.id join teams t on t.id=rt.team_id where x.id=r and x.published and t.owner=auth.uid() and t.status='approved') $$;
drop policy team_read on teams;
create policy team_read on teams for select to authenticated using(owns_team(id) or judges_team(id));
drop policy problem_read on problem_statements;
create policy problem_read on problem_statements for select to authenticated using((published and role_of()='participant') or (role_of()='judge' and exists(select 1 from problem_selections s where s.problem_id=id and judges_team(s.team_id))));
drop policy publication_read on leaderboard_publications;
create policy publication_read on leaderboard_publications for select to authenticated using(published and role_of() is not null);
create index problem_selections_problem_idx on problem_selections(problem_id);
create index submissions_round_idx on submissions(round_id);
create index evaluations_round_idx on evaluations(round_id,team_id);
create index round_teams_team_idx on round_teams(team_id);
create index judge_assignments_judge_idx on judge_assignments(judge_id);
create function valid_file_type(filename text,content_type text) returns boolean language sql immutable as $$ select case lower(regexp_replace(filename,'^.*\.','')) when 'pdf' then content_type='application/pdf' when 'ppt' then content_type='application/vnd.ms-powerpoint' when 'pptx' then content_type='application/vnd.openxmlformats-officedocument.presentationml.presentation' when 'doc' then content_type='application/msword' when 'docx' then content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document' when 'jpg' then content_type='image/jpeg' when 'jpeg' then content_type='image/jpeg' when 'png' then content_type='image/png' when 'webp' then content_type='image/webp' when 'mp4' then content_type='video/mp4' when 'mov' then content_type='video/quicktime' when 'webm' then content_type='video/webm' when 'zip' then content_type in ('application/zip','application/x-zip-compressed') else false end $$;
alter table submission_files add constraint accepted_mime check(valid_file_type(name,mime));
-- The RPC signatures are explicitly restricted to authenticated accounts.
revoke execute on function register_team(text,text,jsonb),select_problem(uuid),save_submission(uuid,text,text,text,boolean),attach_file(uuid,text,text,bigint,text),save_evaluation(uuid,uuid,numeric,text,boolean),problem_counts() from public,anon;
grant execute on function register_team(text,text,jsonb),select_problem(uuid),save_submission(uuid,text,text,text,boolean),attach_file(uuid,text,text,bigint,text),save_evaluation(uuid,uuid,numeric,text,boolean),problem_counts() to authenticated;
alter publication supabase_realtime add table problem_statements,problem_selections,rounds,announcements,leaderboard_publications,evaluations;
