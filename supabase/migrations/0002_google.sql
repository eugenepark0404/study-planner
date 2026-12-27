-- Google Calendar sync. Client writes mark an item for pushing; the server
-- (service_role) sets needs_push itself, so what it pulls is not pushed back.
alter table public.items
  add column end_date date,
  add column google_id text,
  add column needs_push boolean not null default true,
  add constraint items_span check (end_date is null or (end_date > date and start_min is null)),
  add constraint items_google unique (user_id, google_id);

create index items_push on public.items (user_id) where needs_push;

-- Tokens are encrypted by the app and never readable by browsers: no policies, no grants.
create table public.google_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  refresh_token text,
  sync_token text,
  full_synced_at timestamptz,
  synced_at timestamptz,
  lock_until timestamptz
);
create table public.google_deletes (
  user_id uuid not null references auth.users (id) on delete cascade,
  google_id text not null,
  primary key (user_id, google_id)
);
alter table public.google_accounts enable row level security;
alter table public.google_deletes enable row level security;
revoke all on public.google_accounts, public.google_deletes from anon, authenticated;
grant select, insert, update, delete on public.google_accounts, public.google_deletes to service_role;
grant select, insert, update, delete on public.items to service_role;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('role', true), '') <> 'service_role' then
    new.updated_at = now();
    new.needs_push = true;
  end if;
  return new;
end $$;
drop trigger items_touch on public.items;
create trigger items_touch before insert or update on public.items
  for each row execute function public.touch_updated_at();

-- Runs as owner because users cannot write google_deletes directly.
create function public.queue_google_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.google_id is not null and coalesce(current_setting('role', true), '') = 'authenticated' then
    insert into public.google_deletes (user_id, google_id)
    values (old.user_id, old.google_id) on conflict do nothing;
  end if;
  return old;
end $$;
revoke execute on function public.queue_google_delete() from public, anon, authenticated;
create trigger items_google_delete after delete on public.items
  for each row execute function public.queue_google_delete();
