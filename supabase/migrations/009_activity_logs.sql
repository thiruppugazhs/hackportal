begin;

drop trigger if exists portal_activity_notify on public.audit_logs;

alter table public.audit_logs
  add column actor_role text not null default 'admin' check (actor_role in ('admin','judge','participant')),
  add column actor_name text;

update public.audit_logs as log
set actor_name = profile.name,
    actor_role = profile.role
from public.profiles as profile
where profile.id = log.actor;

alter table public.audit_logs drop constraint audit_logs_actor_fkey;
alter table public.audit_logs add constraint audit_logs_actor_fkey
  foreign key (actor) references public.profiles(id) on delete set null;

create index audit_logs_role_time_idx
  on public.audit_logs(actor_role, created_at desc, id desc);

drop policy admin_all on public.audit_logs;
create policy audit_admin_read on public.audit_logs for select to authenticated
  using (public.role_of() = 'admin');
create policy audit_admin_insert on public.audit_logs for insert to authenticated
  with check (public.role_of() = 'admin' and actor = (select auth.uid()));
revoke all on public.audit_logs from public, anon, authenticated;
grant select, insert on public.audit_logs to authenticated;
grant insert on public.audit_logs to service_role;

create function public.snapshot_audit_actor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select profile.role, profile.name into strict new.actor_role, new.actor_name
  from public.profiles as profile
  where profile.id = new.actor;
  return new;
end;
$$;
revoke execute on function public.snapshot_audit_actor() from public, anon, authenticated;

create trigger audit_snapshot_actor before insert on public.audit_logs
  for each row execute function public.snapshot_audit_actor();

-- Keep operational admin notifications separate from routine activity in the log.
create trigger portal_activity_notify after insert on public.audit_logs
  for each row when (
    new.actor_role = 'admin'
    and new.action not in ('signed_in','signed_out','password_changed','attachment_opened','attachment_download_requested','export_downloaded')
  ) execute function public.portal_activity_notification();

create function public.audit_portal_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_role text := public.role_of();
  activity text;
begin
  if actor_role = 'participant' then
    case tg_table_name
      when 'teams' then activity := 'registration_requested';
      when 'submissions' then
        if new.status = 'submitted' then activity := 'submission_finalized';
        else activity := 'submission_draft_saved';
        end if;
      when 'submission_files' then activity := 'attachment_uploaded';
      else return new;
    end case;
  elsif actor_role = 'judge' and tg_table_name = 'evaluations' then
    if new.submitted then activity := 'evaluation_submitted';
    else activity := 'evaluation_draft_saved';
    end if;
  else
    return new;
  end if;

  insert into public.audit_logs(actor, action, details)
  values (actor_id, activity, pg_catalog.jsonb_build_object('id', new.id));
  return new;
end;
$$;
revoke execute on function public.audit_portal_write() from public, anon, authenticated;

create trigger audit_registration after insert on public.teams
  for each row execute function public.audit_portal_write();
create trigger audit_submission after insert or update on public.submissions
  for each row execute function public.audit_portal_write();
create trigger audit_attachment after insert on public.submission_files
  for each row execute function public.audit_portal_write();
create trigger audit_evaluation after insert or update on public.evaluations
  for each row execute function public.audit_portal_write();

commit;
