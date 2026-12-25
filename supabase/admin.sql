-- The admin dashboard and deactivating accounts. Run once, after schema.sql:
-- Supabase dashboard > SQL Editor > paste all of this > Run.
-- Then make yourself the admin with the line at the very bottom (put in your own email).
--
-- Every check happens here on the server: the page only shows what these functions allow.
-- Nobody's neotes are ever read: only email, name, when they joined and when they last synced.

-- Who may open the admin page. Nobody can read or change this table except through SQL Editor.
create table if not exists public.admins (
  user_id uuid primary key references auth.users on delete cascade
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

-- When each person last synced, and whether the admin deactivated them.
create table if not exists public.people (
  user_id uuid primary key references auth.users on delete cascade,
  last_active timestamptz not null default now(),
  deactivated boolean not null default false
);
alter table public.people enable row level security;
revoke all on public.people from anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;
revoke execute on function public.is_admin from public, anon;
grant execute on function public.is_admin to authenticated;

create or replace function public.is_deactivated(person uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select p.deactivated from public.people p where p.user_id = person), false);
$$;
revoke execute on function public.is_deactivated from public, anon;
grant execute on function public.is_deactivated to authenticated;

-- The app calls this after a sync. False means the account is deactivated.
create or replace function public.seen()
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  insert into public.people as p (user_id) values (me)
    on conflict (user_id) do update set last_active = now();
  return not public.is_deactivated(me);
end;
$$;
revoke execute on function public.seen from public, anon;
grant execute on function public.seen to authenticated;

-- A deactivated account reads and saves nothing.
drop policy if exists "Read your own notes" on public.notes;
create policy "Read your own notes" on public.notes
  for select to authenticated
  using (user_id = (select auth.uid()) and not public.is_deactivated((select auth.uid())));

create or replace function public.save_note(note_id uuid, note jsonb, base_rev bigint)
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
  if public.is_deactivated(me) then
    raise exception 'Account deactivated';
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

-- Everyone, for the admin page.
create or replace function public.admin_people()
returns table (
  id uuid, email text, name text, joined timestamptz, last_active timestamptz,
  deactivated boolean, admin boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  return query
    select u.id, u.email::text, nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
      u.created_at,
      nullif(greatest(coalesce(p.last_active, '-infinity'), coalesce(u.last_sign_in_at, '-infinity')), '-infinity'),
      coalesce(p.deactivated, false),
      exists (select 1 from public.admins a where a.user_id = u.id)
    from auth.users u
    left join public.people p on p.user_id = u.id
    order by u.created_at;
end;
$$;
revoke execute on function public.admin_people from public, anon;
grant execute on function public.admin_people to authenticated;

-- Deactivate blocks sign-in and sync and signs the person out everywhere. Their neotes are kept.
create or replace function public.admin_set_active(person uuid, active boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if person = auth.uid() then
    raise exception 'You cannot deactivate yourself';
  end if;
  insert into public.people as p (user_id, deactivated) values (person, not active)
    on conflict (user_id) do update set deactivated = not active;
  -- A far-off date, the way Supabase bans: its auth server can't read 'infinity'.
  update auth.users set banned_until = case when active then null else now() + interval '100 years' end
    where id = person;
  if not active then
    delete from auth.sessions where user_id = person;
  end if;
end;
$$;
revoke execute on function public.admin_set_active from public, anon;
grant execute on function public.admin_set_active to authenticated;

-- Deletes the account and its synced neotes for good.
create or replace function public.admin_remove(person uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if person = auth.uid() then
    raise exception 'You cannot remove yourself';
  end if;
  delete from auth.users where id = person;
end;
$$;
revoke execute on function public.admin_remove from public, anon;
grant execute on function public.admin_remove to authenticated;

-- Also run account-status.sql, which lets the app tell people their account was deactivated or removed.

-- Make yourself the admin: sign in to Neotes once with this email first, then run this line.
-- insert into public.admins (user_id) select id from auth.users where email = 'YOUR EMAIL HERE';
