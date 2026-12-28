-- The owner's memory aid for a word that keeps being missed.
alter table public.voca_progress add column clue text check (char_length(clue) <= 200);

/* As before, and a device that does not know the clue leaves it alone. */
create or replace function public.sync_voca(p_user uuid, p_changes jsonb, p_all boolean) returns jsonb
language plpgsql set search_path = '' as $$
begin
  insert into public.voca_progress as v (user_id, word, box, due, answered, misses, at, clue)
    select p_user, key, (value->>'b')::smallint, (value->>'due')::date, (value->>'t')::date,
      (value->>'m')::integer, (value->>'at')::bigint, value->>'c'
    from jsonb_each(p_changes)
  on conflict (user_id, word) do update
    set box = excluded.box, due = excluded.due, answered = excluded.answered, misses = excluded.misses, at = excluded.at,
      clue = coalesce(excluded.clue, v.clue)
    where excluded.at > v.at;
  if not p_all then return null; end if;
  return (
    select coalesce(jsonb_object_agg(word, jsonb_strip_nulls(jsonb_build_object(
      'b', box, 'due', due, 't', answered, 'm', misses, 'at', at, 'c', clue))), '{}')
    from public.voca_progress where user_id = p_user
  );
end $$;
