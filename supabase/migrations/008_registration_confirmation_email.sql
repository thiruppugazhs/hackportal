begin;

create table public.registration_confirmation_emails (
  team_id uuid primary key references public.teams(id) on delete cascade,
  approval_id uuid not null unique default gen_random_uuid(),
  claim_until timestamptz,
  accepted_at timestamptz
);

alter table public.registration_confirmation_emails enable row level security;
revoke all on public.registration_confirmation_emails from public, anon, authenticated;
grant select, update on public.registration_confirmation_emails to service_role;

create function public.queue_registration_confirmation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.registration_confirmation_emails (team_id)
  values (new.id)
  on conflict (team_id) do update
    set approval_id = excluded.approval_id,
        claim_until = null,
        accepted_at = null;
  return new;
end;
$$;

revoke execute on function public.queue_registration_confirmation() from public, anon, authenticated;

create trigger queue_registration_confirmation_on_approval
after update of status on public.teams
for each row
when (old.status is distinct from new.status and new.status = 'approved')
execute function public.queue_registration_confirmation();

commit;
