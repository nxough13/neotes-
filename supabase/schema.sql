-- The online copy of the notes. Run once: Supabase dashboard > SQL Editor > paste > Run.

create table public.notes (
  user_id uuid not null references auth.users on delete cascade,
  id uuid not null,
  -- The note exactly as the app stores it. Null once it is deleted for good.
  data jsonb,
  -- Goes up by one with every change a person makes, so a device can ask "what is new since 41?"
  rev bigint not null,
  primary key (user_id, id)
);
create index notes_rev on public.notes (user_id, rev);

-- Everyone sees only their own notes, and changes go through save_note below.
alter table public.notes enable row level security;
create policy "Read your own notes" on public.notes
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.notes from anon, authenticated;
grant select on public.notes to authenticated;

-- Saves a note only if it has not changed since the device last saw it (base_rev, 0 for a new
-- note). Otherwise nothing is written, and the device gets the newer copy to merge with its own.
create function public.save_note(note_id uuid, note jsonb, base_rev bigint)
returns table (saved boolean, rev bigint, data jsonb)
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  existing public.notes;
  next_rev bigint;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  -- One save at a time per person, so revs become visible in order and no device skips one.
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));

  select * into existing from public.notes n where n.user_id = me and n.id = note_id;
  if coalesce(existing.rev, 0) <> base_rev then
    return query select false, coalesce(existing.rev, 0), existing.data;
    return;
  end if;

  select coalesce(max(n.rev), 0) + 1 into next_rev from public.notes n where n.user_id = me;
  insert into public.notes as n (user_id, id, data, rev)
    values (me, note_id, note, next_rev)
    on conflict (user_id, id) do update set data = excluded.data, rev = excluded.rev;
  return query select true, next_rev, null::jsonb;
end;
$$;
revoke execute on function public.save_note from public, anon;
grant execute on function public.save_note to authenticated;

-- Tells a person's other devices about a change right away.
alter publication supabase_realtime add table public.notes;
