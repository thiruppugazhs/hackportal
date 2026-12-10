begin;

alter table public.teams drop constraint teams_status_check;
alter table public.teams add constraint teams_status_check
  check (status in ('awaiting_payment','pending','approved','rejected','cancelled'));

create table public.registration_payments (
  team_id uuid primary key references public.teams(id),
  amount_paise integer not null check (amount_paise > 0),
  order_id text unique,
  order_claim_until timestamptz,
  payment_id text unique,
  paid_at timestamptz,
  check ((payment_id is null) = (paid_at is null)),
  check (payment_id is null or order_id is not null)
);
alter table public.registration_payments enable row level security;
revoke all on public.registration_payments from public, anon, authenticated;
grant select, update on public.registration_payments to service_role;

revoke execute on function public.register_team(text,text,jsonb,text) from public, anon, authenticated;

create function public.start_paid_registration(
  participant_id uuid, team_name text, participation text, members jsonb,
  team_avatar text, fee_paise integer
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  s public.event_settings;
  participant_email text;
  existing_team public.teams;
  new_team_id uuid;
  member jsonb;
  size integer := jsonb_array_length(members);
begin
  select email into participant_email from public.profiles
  where id = participant_id and role = 'participant' and active and email_verified
  for update;
  if not found then raise exception 'Participant required'; end if;

  select * into existing_team from public.teams where owner = participant_id;
  if found then
    if existing_team.status = 'awaiting_payment' then return existing_team.id; end if;
    raise exception 'You already have a registration.';
  end if;

  select * into strict s from public.event_settings where id;
  if not coalesce(s.registration_open, false)
     or now() < s.registration_start or now() > s.registration_end then
    raise exception 'Registration closed';
  end if;
  if participation = 'individual' then
    if not coalesce(s.individual_allowed, false) or size <> 1 then
      raise exception 'Individual registration unavailable';
    end if;
  elsif participation = 'team' then
    if not coalesce(s.team_allowed, false) or size not between s.min_team and s.max_team then
      raise exception 'Invalid team size';
    end if;
  else
    raise exception 'Invalid participation type';
  end if;
  if lower(members->0->>'email') is distinct from lower(participant_email) then
    raise exception 'Leader email must match account';
  end if;

  insert into public.teams(owner, name, kind, status, avatar)
  values (participant_id, team_name, participation, 'awaiting_payment', team_avatar)
  returning id into new_team_id;
  for member in select * from jsonb_array_elements(members) loop
    insert into public.team_members(team_id, name, email, phone, college, department, year, roll)
    values (new_team_id, member->>'name', lower(member->>'email'), member->>'phone',
            member->>'college', member->>'department', member->>'year', member->>'roll');
  end loop;
  insert into public.registration_payments(team_id, amount_paise) values (new_team_id, fee_paise);
  return new_team_id;
end $$;

create function public.confirm_paid_registration(
  gateway_order text, gateway_payment text, gateway_amount integer
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  registration public.registration_payments;
begin
  select * into strict registration from public.registration_payments
  where order_id = gateway_order for update;
  if registration.amount_paise <> gateway_amount then raise exception 'Payment amount mismatch'; end if;
  if registration.payment_id = gateway_payment then return registration.team_id; end if;
  if registration.payment_id is not null then raise exception 'Order already paid'; end if;

  update public.registration_payments set payment_id = gateway_payment, paid_at = now()
  where team_id = registration.team_id;
  update public.teams set status = 'approved'
  where id = registration.team_id and status = 'awaiting_payment';
  if not found then raise exception 'Registration is no longer awaiting payment'; end if;
  return registration.team_id;
end $$;

create function public.prevent_unpaid_registration_status_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'awaiting_payment' and new.status <> old.status
     and not exists (select 1 from public.registration_payments where team_id = old.id and paid_at is not null)
  then raise exception 'Registration is awaiting payment'; end if;
  return new;
end $$;
create trigger prevent_unpaid_registration_status_change
before update of status on public.teams for each row
execute function public.prevent_unpaid_registration_status_change();

revoke execute on function public.start_paid_registration(uuid,text,text,jsonb,text,integer),
  public.confirm_paid_registration(text,text,integer),
  public.prevent_unpaid_registration_status_change() from public, anon, authenticated;
grant execute on function public.start_paid_registration(uuid,text,text,jsonb,text,integer),
  public.confirm_paid_registration(text,text,integer) to service_role;

-- A saved checkout does not count as a completed registration notification.
drop trigger portal_activity_notify on public.teams;
create trigger portal_activity_notify after insert or update on public.teams
for each row when (new.status <> 'awaiting_payment')
execute function public.portal_activity_notification();

commit;
