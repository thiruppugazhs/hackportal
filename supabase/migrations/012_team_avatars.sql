begin;

-- 1. Persist selected team avatar identifier on teams.
alter table public.teams
  add column if not exists avatar text not null default 'cat';

alter table public.teams drop constraint if exists teams_avatar_check;
alter table public.teams add constraint teams_avatar_check
  check (avatar in (
    'cat','corgi','fox','panda','bunny',
    'penguin','owl','bear','tiger','wolf',
    'deer','squirrel','koala','dolphin','frog',
    'cheetah','elephant','giraffe','hippo','raccoon'
  ));

-- 2. Extend register_team RPC to accept and persist team_avatar (defaulting to 'cat').
drop function if exists public.register_team(text, text, jsonb);

create or replace function public.register_team(
  team_name text,
  participation text,
  members jsonb,
  team_avatar text default 'cat'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  s event_settings;
  t uuid;
  m jsonb;
  n int;
  chosen_avatar text := coalesce(nullif(trim(team_avatar), ''), 'cat');
begin
  if role_of() is distinct from 'participant' then
    raise exception 'Participant required';
  end if;
  if not (chosen_avatar = any(array[
    'cat','corgi','fox','panda','bunny',
    'penguin','owl','bear','tiger','wolf',
    'deer','squirrel','koala','dolphin','frog',
    'cheetah','elephant','giraffe','hippo','raccoon'
  ])) then
    raise exception 'Invalid team avatar';
  end if;
  select * into s from event_settings;
  n := jsonb_array_length(members);
  if not s.registration_open
    or (s.registration_start is not null and now() < s.registration_start)
    or (s.registration_end is not null and now() > s.registration_end)
  then
    raise exception 'Registration closed';
  end if;
  if participation = 'individual' then
    if not s.individual_allowed or n <> 1 then
      raise exception 'Individual registration unavailable';
    end if;
  elsif participation = 'team' then
    if not s.team_allowed or n < s.min_team or n > s.max_team then
      raise exception 'Invalid team size';
    end if;
  else
    raise exception 'Invalid participation type';
  end if;
  if lower(members->0->>'email') <> (select lower(email) from profiles where id = auth.uid()) then
    raise exception 'Leader email must match account';
  end if;
  insert into teams(owner, name, kind, status, avatar)
  values (
    auth.uid(),
    team_name,
    participation,
    case when s.approval_required then 'pending' else 'approved' end,
    chosen_avatar
  )
  returning id into t;
  for m in select * from jsonb_array_elements(members) loop
    insert into team_members(team_id, name, email, phone, college, department, year, roll)
    values (
      t,
      m->>'name',
      lower(m->>'email'),
      m->>'phone',
      m->>'college',
      m->>'department',
      m->>'year',
      m->>'roll'
    );
  end loop;
  return t;
end $$;

grant execute on function public.register_team(text, text, jsonb, text) to authenticated;

-- 3. Authorized team-avatar update RPC for the team owner.
create or replace function public.update_team_avatar(new_avatar text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  t uuid;
  chosen_avatar text := trim(coalesce(new_avatar, ''));
begin
  if role_of() is distinct from 'participant' then
    raise exception 'Participant required';
  end if;
  if not (chosen_avatar = any(array[
    'cat','corgi','fox','panda','bunny',
    'penguin','owl','bear','tiger','wolf',
    'deer','squirrel','koala','dolphin','frog',
    'cheetah','elephant','giraffe','hippo','raccoon'
  ])) then
    raise exception 'Invalid team avatar';
  end if;
  update public.teams
  set avatar = chosen_avatar
  where owner = auth.uid()
  returning id into t;
  if t is null then
    raise exception 'Team not found';
  end if;
  return t;
end $$;

revoke execute on function public.update_team_avatar(text) from public, anon;
grant execute on function public.update_team_avatar(text) to authenticated;

commit;
