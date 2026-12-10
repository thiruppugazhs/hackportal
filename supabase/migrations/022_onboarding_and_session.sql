-- First-time user onboarding:
-- 1. Hide notifications created before a user's account was created so brand-new accounts start at 0.
-- 2. Track first sign-in welcome popup dismissal on profiles.welcome_seen_at.

begin;

alter table public.profiles
  add column if not exists welcome_seen_at timestamptz;

drop policy if exists portal_notifications_read on public.portal_notifications;
create policy portal_notifications_read on public.portal_notifications
  for select to authenticated
  using (
    public.role_of() is not null
    and created_at >= (select p.created_at from public.profiles p where p.id = auth.uid())
    and (recipient = auth.uid() or audience = public.role_of() or audience = 'all')
    and (
      kind = 'activity'
      or exists (
        select 1 from public.announcements a
        where a.id = announcement_id
          and a.published
          and (a.expires_at is null or a.expires_at > now())
          and (a.audience = 'all' or a.audience = public.role_of())
      )
    )
  );

commit;
