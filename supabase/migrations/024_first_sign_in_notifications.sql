begin;

alter table public.profiles add column notifications_since timestamptz;

-- Preserve notification history for accounts that have already signed in.
update public.profiles p
set notifications_since = p.created_at
from auth.users u
where u.id = p.id
  and p.role in ('participant', 'judge')
  and u.last_sign_in_at is not null;

create schema if not exists private;

create function private.start_notification_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles
  set notifications_since = new.last_sign_in_at
  where id = new.id
    and role in ('participant', 'judge')
    and notifications_since is null;
  return new;
end;
$$;

revoke execute on function private.start_notification_history() from public, anon, authenticated;

create trigger start_notification_history
after update of last_sign_in_at on auth.users
for each row when (old.last_sign_in_at is null and new.last_sign_in_at is not null)
execute function private.start_notification_history();

-- A legacy event snapshot can restore profiles without the new column.
create function private.restore_notification_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users u where u.id = new.id and u.last_sign_in_at is not null) then
    new.notifications_since := new.created_at;
  end if;
  return new;
end;
$$;

revoke execute on function private.restore_notification_history() from public, anon, authenticated;

create trigger restore_notification_history
before insert on public.profiles
for each row when (new.role in ('participant', 'judge') and new.notifications_since is null)
execute function private.restore_notification_history();

alter policy portal_notifications_read on public.portal_notifications
  using (
    (select public.role_of()) is not null
    and created_at >= (
      select case when p.role in ('participant', 'judge') then p.notifications_since else p.created_at end
      from public.profiles p where p.id = (select auth.uid())
    )
    and (recipient = (select auth.uid()) or audience = (select public.role_of()) or audience = 'all')
    and (
      kind = 'activity'
      or exists (
        select 1 from public.announcements a
        where a.id = announcement_id
          and a.published
          and (a.expires_at is null or a.expires_at > now())
          and (a.audience = 'all' or a.audience = (select public.role_of()))
      )
    )
  );

commit;
