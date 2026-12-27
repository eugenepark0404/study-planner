-- Phones running the app. Only the server touches this table: no policies, no
-- grants to browsers. A phone proves itself with a random secret kept as a hash.
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  secret_hash text not null unique,
  push_token text,
  -- Minutes before a planned time; null turns reminders off.
  remind_min smallint default 10 check (remind_min between 0 and 1440),
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
create index devices_user on public.devices (user_id);
alter table public.devices enable row level security;
revoke all on public.devices from anon, authenticated;
grant select, insert, update, delete on public.devices to service_role;
