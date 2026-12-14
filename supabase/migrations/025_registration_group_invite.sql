begin;

create schema if not exists private;

create table private.registration_group_invites (
  event_id uuid references public.event_library(id) on delete cascade,
  unique nulls not distinct (event_id),
  revision uuid not null default gen_random_uuid(),
  invite_url text not null check (
    length(invite_url) between 9 and 1500 and invite_url ~ '^https://[^[:space:]]+$'
  ),
  enabled boolean not null default false
);

alter table private.registration_group_invites enable row level security;
revoke all on private.registration_group_invites from public, anon, authenticated;

alter table public.teams add column group_invite_acknowledged_id uuid;

insert into public.workspace_updates (topic) values ('registration_group_invites') on conflict do nothing;

create trigger workspace_notify
after insert or update or delete on private.registration_group_invites
for each statement execute function public.notify_workspace_update();

create function private.live_group_invite_event() returns uuid
language sql stable set search_path = '' as $$
  select id from public.event_library where status = 'live';
$$;

revoke execute on function private.live_group_invite_event() from public, anon, authenticated;

create function public.get_registration_group_invite()
returns table (revision uuid, invite_url text, enabled boolean)
language sql stable security definer set search_path = '' as $$
  select invite.revision, invite.invite_url, invite.enabled
  from private.registration_group_invites invite
  where invite.event_id is not distinct from private.live_group_invite_event()
    and (
      public.role_of() = 'admin'
      or (
        public.role_of() = 'participant' and invite.enabled and exists (
          select 1 from public.teams team
          where team.owner = auth.uid() and team.status = 'approved'
            and team.group_invite_acknowledged_id is distinct from invite.revision
        )
      )
    );
$$;

create function public.save_registration_group_invite(p_url text, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  live_event uuid := private.live_group_invite_event();
begin
  if public.role_of() is distinct from 'admin' then
    raise exception 'Only admins can configure the group invite.' using errcode = '42501';
  end if;

  if p_url is not null then
    insert into private.registration_group_invites as invite (event_id, invite_url)
    values (live_event, p_url)
    on conflict (event_id) do update
    set invite_url = excluded.invite_url,
        revision = case when invite.invite_url = excluded.invite_url then invite.revision
                        else gen_random_uuid() end;
  elsif p_enabled is not null then
    update private.registration_group_invites
    set enabled = p_enabled
    where event_id is not distinct from live_event;
    if not found and p_enabled then
      raise exception 'Save a group invite link before enabling the requirement.';
    end if;
  end if;
end;
$$;

create function public.confirm_registration_group_invite(p_revision uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if public.role_of() is distinct from 'participant' then
    return false;
  end if;

  perform 1 from private.registration_group_invites
  where event_id is not distinct from private.live_group_invite_event()
    and revision = p_revision and enabled
  for share;
  if not found then
    return false;
  end if;

  update public.teams
  set group_invite_acknowledged_id = p_revision
  where owner = auth.uid() and status = 'approved';
  return found;
end;
$$;

revoke execute on function public.get_registration_group_invite() from public, anon, authenticated;
revoke execute on function public.save_registration_group_invite(text, boolean) from public, anon, authenticated;
revoke execute on function public.confirm_registration_group_invite(uuid) from public, anon, authenticated;
grant execute on function public.get_registration_group_invite() to authenticated;
grant execute on function public.save_registration_group_invite(text, boolean) to authenticated;
grant execute on function public.confirm_registration_group_invite(uuid) to authenticated;

commit;
