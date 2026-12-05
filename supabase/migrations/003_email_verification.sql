-- Separate publication from the organizer's explicit permission to reserve a problem.
alter table public.event_settings alter column selection_open set default false;
update public.event_settings set selection_open=false;
alter table public.profiles add column if not exists email_verified boolean not null default false;
update public.profiles p set email_verified=true from auth.users u where p.id=u.id and u.email_confirmed_at is not null;

create table public.email_challenges (
  email text not null, purpose text not null check(purpose in ('signup','selection')),
  target text not null, digest text not null, issued_at timestamptz not null default now(),
  expires_at timestamptz not null, attempts integer not null default 0,
  window_start timestamptz not null default now(), sends integer not null default 1,
  consumed boolean not null default false, primary key(email,purpose)
);
alter table public.email_challenges enable row level security;
revoke all on public.email_challenges from anon,authenticated;

create function public.issue_email_challenge(e text, p text, t text, d text) returns boolean
language plpgsql security definer set search_path=public as $$
begin
  insert into email_challenges(email,purpose,target,digest,expires_at) values(e,p,t,d,now()+interval '10 minutes')
  on conflict(email,purpose) do update set target=excluded.target,digest=excluded.digest,issued_at=now(),expires_at=excluded.expires_at,attempts=0,consumed=false,
    window_start=case when email_challenges.window_start<now()-interval '1 hour' then now() else email_challenges.window_start end,
    sends=case when email_challenges.window_start<now()-interval '1 hour' then 1 else email_challenges.sends+1 end
  where email_challenges.issued_at<=now()-interval '60 seconds' and (email_challenges.window_start<now()-interval '1 hour' or email_challenges.sends<5);
  return found;
end $$;

create function public.consume_email_challenge(e text,p text,t text,d text) returns boolean
language plpgsql security definer set search_path=public as $$
declare c email_challenges; begin
  select * into c from email_challenges where email=e and purpose=p for update;
  if not found or c.consumed or c.expires_at<=now() or c.attempts>=5 or c.target<>t then return false; end if;
  if c.digest<>d then update email_challenges set attempts=attempts+1 where email=e and purpose=p; return false; end if;
  update email_challenges set consumed=true where email=e and purpose=p; return true;
end $$;

-- No participant may reserve a slot through the old unverified RPC.
revoke execute on function public.select_problem(uuid) from public,anon,authenticated;
create function public.select_problem_verified(u uuid,p uuid,d text) returns text
language plpgsql security definer set search_path=public as $$
declare t uuid; previous uuid; cap int; s event_settings; e text; begin
  select lower(email) into e from profiles where id=u and role='participant' and active and email_verified;
  if e is null then return 'Verified participant account required'; end if;
  select * into s from event_settings where id=true for share;
  if not found or not s.selection_open then return 'Problem selection is closed'; end if;
  select id into t from teams where owner=u and status='approved' for update;
  if t is null then return 'Approved registration required'; end if;
  select problem_id into previous from problem_selections where team_id=t;
  if previous=p then return 'Problem already selected'; end if;
  if previous is not null and not s.allow_change then return 'Changes are disabled'; end if;
  select capacity into cap from problem_statements where id=p and published for update;
  if cap is null then return 'Problem unavailable'; end if;
  if (select count(*) from problem_selections where problem_id=p)>=cap then return 'Problem is full'; end if;
  if not consume_email_challenge(e,'selection',u::text||':'||p::text,d) then return 'Invalid or expired verification code'; end if;
  insert into problem_selections(team_id,problem_id,created_at) values(t,p,now()) on conflict(team_id) do update set problem_id=excluded.problem_id,created_at=now();
  return 'ok';
end $$;
revoke execute on function public.issue_email_challenge(text,text,text,text),public.consume_email_challenge(text,text,text,text),public.select_problem_verified(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.issue_email_challenge(text,text,text,text),public.consume_email_challenge(text,text,text,text),public.select_problem_verified(uuid,uuid,text) to service_role;
-- Unverified participants have no participant privileges even if Auth signup is enabled.
create or replace function public.role_of() returns text language sql stable security definer set search_path=public as $$ select role from profiles where id=auth.uid() and active and (role<>'participant' or email_verified) $$;
alter publication supabase_realtime add table public.event_settings;
