alter table public.event_settings
  add column if not exists countdown_ends_at timestamptz;
