begin;

alter table public.profiles add column account_deleted_at timestamptz;

-- Keep the Auth row and profile ID for linked registrations and payments.
-- Synchronize the portal access flag in the same transaction as the Auth change.
create function public.sync_participant_auth_access()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null then
    update public.profiles
    set active = false,
        account_deleted_at = new.deleted_at,
        name = 'Deleted participant',
        email = new.id::text || '@deleted.invalid',
        phone = null,
        avatar_url = null
    where id = new.id and role = 'participant' and account_deleted_at is null;
  elsif new.banned_until is distinct from old.banned_until then
    update public.profiles
    set active = new.banned_until is null or new.banned_until <= now()
    where id = new.id and role = 'participant' and account_deleted_at is null;
  end if;
  return new;
end;
$$;

revoke execute on function public.sync_participant_auth_access() from public, anon, authenticated;

create trigger sync_portal_participant_auth_access
after update of deleted_at, banned_until on auth.users
for each row
when (old.deleted_at is distinct from new.deleted_at or old.banned_until is distinct from new.banned_until)
execute function public.sync_participant_auth_access();

-- Old access tokens must also respect the portal account status.
alter policy ticket_own_read on public.support_tickets
  using (public.role_of() = 'participant' and participant_id = auth.uid());
alter policy message_own_read on public.support_messages
  using (public.role_of() = 'participant' and exists (
    select 1 from public.support_tickets t where t.id = ticket_id and t.participant_id = auth.uid()
  ));

commit;
