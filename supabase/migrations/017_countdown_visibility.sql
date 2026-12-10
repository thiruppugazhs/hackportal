alter table public.event_settings add column countdown_published boolean;

-- Keep any countdown already visible before this migration published.
update public.event_settings
set countdown_published = (countdown_ends_at is not null);

alter table public.event_settings
  alter column countdown_published set default false,
  alter column countdown_published set not null,
  add constraint countdown_publication_requires_deadline
    check (not countdown_published or countdown_ends_at is not null);
