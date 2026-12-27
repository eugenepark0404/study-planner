alter table public.items add constraint items_owner unique (user_id, id);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  color text not null default 'green'
    check (color in ('green', 'blue', 'violet', 'rose', 'amber', 'slate')),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

-- ended_at is null while the timer runs. focus_min/break_min are set for a
-- pomodoro; its phases follow from started_at, so every device agrees on them.
create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid,
  item_id uuid,
  title text not null default '' check (char_length(title) <= 200),
  started_at timestamptz not null default now(),
  ended_at timestamptz check (ended_at > started_at),
  focus_min smallint check (focus_min between 1 and 180),
  break_min smallint check (break_min between 1 and 60),
  updated_at timestamptz not null default now(),
  google_id text,
  needs_push boolean not null default true,
  constraint sessions_phases check ((focus_min is null) = (break_min is null)),
  -- The owner is part of each key, so a session cannot point at someone else's rows.
  foreign key (user_id, subject_id) references public.subjects (user_id, id) on delete set null (subject_id),
  foreign key (user_id, item_id) references public.items (user_id, id) on delete set null (item_id)
);
create unique index sessions_one_running on public.study_sessions (user_id) where ended_at is null;
create index sessions_user_time on public.study_sessions (user_id, started_at);
create index sessions_item on public.study_sessions (user_id, item_id) where item_id is not null;

alter table public.subjects enable row level security;
alter table public.study_sessions enable row level security;
create policy "own subjects" on public.subjects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own sessions" on public.study_sessions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.subjects, public.study_sessions from anon;
grant select, insert, update, delete on public.subjects, public.study_sessions to authenticated, service_role;

create trigger sessions_touch before insert or update on public.study_sessions
  for each row execute function public.touch_updated_at();
create trigger sessions_google_delete after delete on public.study_sessions
  for each row execute function public.queue_google_delete();

alter table public.google_accounts add column push_sessions boolean not null default false;

-- These run as the caller, so row level security applies.
create function public.stop_timer() returns void
language sql set search_path = '' as $$
  -- A few seconds is a mistaken tap, not a record.
  delete from public.study_sessions
    where user_id = (select auth.uid()) and ended_at is null and started_at > now() - interval '5 seconds';
  update public.study_sessions set ended_at = now()
    where user_id = (select auth.uid()) and ended_at is null;
$$;

create function public.start_timer(
  p_subject uuid default null, p_item uuid default null, p_title text default '',
  p_focus int default null, p_break int default null
) returns setof public.study_sessions
language plpgsql set search_path = '' as $$
begin
  perform public.stop_timer();
  return query insert into public.study_sessions (subject_id, item_id, title, focus_min, break_min)
    values (p_subject, p_item, coalesce(p_title, ''), p_focus, p_break) returning *;
end $$;

create function public.server_time() returns timestamptz
language sql stable set search_path = '' as $$ select now() $$;

revoke execute on function public.stop_timer(), public.start_timer(uuid, uuid, text, int, int), public.server_time() from public, anon;
grant execute on function public.stop_timer(), public.start_timer(uuid, uuid, text, int, int), public.server_time() to authenticated;

alter publication supabase_realtime add table public.subjects, public.study_sessions;
