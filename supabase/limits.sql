-- Keeps one account from filling the shared free storage. Run once, after schema.sql:
-- Supabase dashboard > SQL Editor > paste > Run. Running it again is fine.

-- At most 2 MB for one neote and 50 MB for one account. Deleting a neote, or making it smaller,
-- always works, so a full account can be cleaned up. src/lib/cloud.ts knows these two messages.
create or replace function public.check_note_size()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  old_size bigint;
  new_size bigint := coalesce(octet_length(new.data::text), 0);
  used bigint;
begin
  select coalesce(octet_length(n.data::text), 0) into old_size
    from public.notes n where n.user_id = new.user_id and n.id = new.id;
  if new_size = 0 or new_size <= coalesce(old_size, -1) then
    return new;
  end if;
  if new_size > 2 * 1024 * 1024 then
    raise exception 'Neote too big';
  end if;
  -- As stored, plus a little for each row, so very many tiny neotes count too.
  select coalesce(sum(coalesce(pg_column_size(n.data), 0) + 200), 0) into used
    from public.notes n where n.user_id = new.user_id and n.id <> new.id;
  if used + pg_column_size(new.data) > 50 * 1024 * 1024 then
    raise exception 'Account storage full';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_note_size from public, anon, authenticated;

-- save_note always inserts (on conflict it updates), so this runs for every save.
drop trigger if exists check_note_size on public.notes;
create trigger check_note_size before insert on public.notes
  for each row execute function public.check_note_size();

-- Supabase sends "this row was deleted" to everyone, whatever the policies say. Neotes never
-- needs it: a neote deleted for good is saved as empty. Only removing an account deletes rows.
alter publication supabase_realtime set (publish = 'insert, update');
