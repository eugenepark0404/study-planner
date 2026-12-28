-- What was learned from the word book, shared by the phone page and the TOEFL notes.
create table public.voca_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- day.number in the book
  word text not null check (word ~ '^[0-9]{1,2}\.[0-9]{1,3}$'),
  box smallint not null check (box between 0 and 5),
  due date not null,
  answered date not null,
  misses integer not null default 0 check (misses >= 0),
  -- When it was answered, in milliseconds on that device's clock; the latest answer wins.
  at bigint not null,
  primary key (user_id, word)
);

-- Only the site's server reads and writes it.
alter table public.voca_progress enable row level security;
revoke all on public.voca_progress from anon, authenticated;
grant select, insert, update, delete on public.voca_progress to service_role;

/* Takes a device's answers, then gives back everything when asked to. */
create function public.sync_voca(p_user uuid, p_changes jsonb, p_all boolean) returns jsonb
language plpgsql set search_path = '' as $$
begin
  insert into public.voca_progress as v (user_id, word, box, due, answered, misses, at)
    select p_user, key, (value->>'b')::smallint, (value->>'due')::date, (value->>'t')::date,
      (value->>'m')::integer, (value->>'at')::bigint
    from jsonb_each(p_changes)
  on conflict (user_id, word) do update
    set box = excluded.box, due = excluded.due, answered = excluded.answered, misses = excluded.misses, at = excluded.at
    where excluded.at > v.at;
  if not p_all then return null; end if;
  return (
    select coalesce(jsonb_object_agg(word, jsonb_build_object('b', box, 'due', due, 't', answered, 'm', misses, 'at', at)), '{}')
    from public.voca_progress where user_id = p_user
  );
end $$;
revoke execute on function public.sync_voca(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.sync_voca(uuid, jsonb, boolean) to service_role;
