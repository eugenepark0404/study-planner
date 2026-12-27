create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  date date not null,
  start_min smallint,
  end_min smallint,
  done boolean not null default false,
  color text not null default 'green'
    check (color in ('green', 'blue', 'violet', 'rose', 'amber', 'slate')),
  note text not null default '' check (char_length(note) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint items_time check (
    (start_min is null and end_min is null)
    or (start_min is not null and end_min is not null
        and start_min >= 0 and end_min > start_min and end_min <= 1440)
  )
);

create index items_user_date on public.items (user_id, date);

alter table public.items enable row level security;

create policy "own items" on public.items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.items to authenticated;
revoke all on public.items from anon;

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger items_touch before update on public.items
  for each row execute function public.touch_updated_at();

alter publication supabase_realtime add table public.items;
