-- Notes and words of the TOEFL notes, shared by its devices and by Claude.
create sequence public.toefl_docs_rev;
create table public.toefl_docs (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('note', 'word')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  -- Null once deleted, so that other devices delete it too.
  data jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 200000),
  -- When it was changed, in milliseconds; the latest change wins.
  at bigint not null,
  -- Grows with every write, so a device can ask for what is new to it.
  rev bigint not null default nextval('public.toefl_docs_rev'),
  primary key (user_id, kind, id)
);
create index toefl_docs_new on public.toefl_docs (user_id, rev);

-- Only the site's server reads and writes it.
alter table public.toefl_docs enable row level security;
revoke all on public.toefl_docs from anon, authenticated;
revoke all on sequence public.toefl_docs_rev from anon, authenticated;
grant select, insert, update, delete on public.toefl_docs to service_role;
grant usage on sequence public.toefl_docs_rev to service_role;

/* Takes changes as [{ k, id, at, d }], then gives back what was written after `p_since`. */
create function public.sync_toefl_docs(p_user uuid, p_docs jsonb, p_since bigint) returns jsonb
language plpgsql set search_path = '' as $$
begin
  insert into public.toefl_docs as t (user_id, kind, id, at, data)
    select p_user, x->>'k', x->>'id', (x->>'at')::bigint, nullif(x->'d', 'null'::jsonb)
    from jsonb_array_elements(p_docs) x
  on conflict (user_id, kind, id) do update
    set data = excluded.data, at = excluded.at, rev = nextval('public.toefl_docs_rev')
    where excluded.at > t.at;
  return (
    select jsonb_build_object(
      'docs', coalesce(jsonb_agg(jsonb_build_object('k', kind, 'id', id, 'at', at, 'd', data) order by rev), '[]'),
      'rev', coalesce(max(rev), p_since))
    from public.toefl_docs where user_id = p_user and rev > p_since
  );
end $$;
revoke execute on function public.sync_toefl_docs(uuid, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.sync_toefl_docs(uuid, jsonb, bigint) to service_role;
