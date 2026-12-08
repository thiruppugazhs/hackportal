begin;

alter table public.audit_logs add column actor_ip inet;

-- Only trusted server-side writes can supply a client address.
alter policy audit_admin_insert on public.audit_logs
  with check (public.role_of() = 'admin' and actor = (select auth.uid()) and actor_ip is null);

commit;
