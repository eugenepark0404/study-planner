-- News from Blackboard, reported by the checker on the owner's computer.
-- Only the server touches these tables. Scores are never sent here.
create table public.blackboard (
  user_id uuid primary key references auth.users (id) on delete cascade,
  secret_hash text not null unique,
  checked_at timestamptz,
  problem text check (problem in ('login', 'site'))
);
create table public.notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (char_length(key) <= 200),
  kind text not null check (kind in ('announcement', 'assignment', 'material', 'grade', 'problem')),
  course text not null default '' check (char_length(course) <= 200),
  title text not null check (char_length(title) <= 300),
  url text check (url ~ '^https://'),
  created_at timestamptz not null default now(),
  unique (user_id, key)
);
create index notices_user_time on public.notices (user_id, created_at);
alter table public.blackboard enable row level security;
alter table public.notices enable row level security;
revoke all on public.blackboard, public.notices from anon, authenticated;
grant select, insert, update, delete on public.blackboard, public.notices to service_role;
