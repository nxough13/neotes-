-- Private Accounts: synced neotes encrypted on the device, so the online copy can't be read here.
-- Run once, after schema.sql, limits.sql, admin.sql and account-status.sql:
-- Supabase dashboard > SQL Editor > paste all of this > Run. Running it again is fine.
--
-- Accounts that never choose keep working exactly as before ("Not chosen yet" works like Open).
-- Nothing here can read a neote of a Private Account: the server only keeps what the devices send,
-- already locked, and checks that it has the right form.

-- The account type. A missing row is the same as 'none'.
create table if not exists public.account_locks (
  user_id uuid primary key references auth.users on delete cascade,
  -- none, open, private, or one of the switches in between, to_private and to_open.
  kind text not null default 'none'
    check (kind in ('none', 'open', 'private', 'to_private', 'to_open')),
  -- Which key locks the neotes now. Kept while switching to Open, so the rest can still be opened.
  key_id text,
  -- The account key, locked with the recovery code. Only the code opens it.
  wrapped_key text,
  -- The account type, sealed by a device holding the key. Devices that hold the key only go back
  -- to readable sync when this record says so, so changing `kind` here can't make them.
  sealed_kind text,
  -- New neotes get a higher number than any before "Start fresh", so no device misses them.
  rev_floor bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.account_locks enable row level security;
drop policy if exists "Read your own lock" on public.account_locks;
create policy "Read your own lock" on public.account_locks
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.account_locks from anon, authenticated;
grant select on public.account_locks to authenticated;

-- Approved devices of a Private Account, for the list in Settings. Only the kind of device.
create table if not exists public.devices (
  user_id uuid not null references auth.users on delete cascade,
  id uuid not null,
  label text not null,
  approved_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.devices enable row level security;
drop policy if exists "Read your own devices" on public.devices;
create policy "Read your own devices" on public.devices
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.devices from anon, authenticated;
grant select on public.devices to authenticated;

-- A new device asking an approved one for the key. Lasts 10 minutes, one at a time, and 3 wrong
-- numbers cancel it. The key itself only passes through locked for the new device.
create table if not exists public.device_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  device_id uuid not null,
  label text not null,
  -- A hash of the new device's public key, sent before it sees the approved device's.
  commitment text not null,
  new_key text,
  new_nonce text,
  old_key text,
  old_nonce text,
  old_label text,
  answered_by uuid,
  key_id text,
  wrapped_key text,
  wrong_tries int not null default 0,
  status text not null default 'open' check (status in ('open', 'approved', 'cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists device_requests_user on public.device_requests (user_id, created_at);
alter table public.device_requests enable row level security;
drop policy if exists "Read your own requests" on public.device_requests;
create policy "Read your own requests" on public.device_requests
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.device_requests from anon, authenticated;
grant select on public.device_requests to authenticated;

-- Other devices hear about a switch or an approval request right away.
do $$
begin
  alter publication supabase_realtime add table public.account_locks;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.device_requests;
exception when duplicate_object then null;
end $$;

-- True when the person typed an email code in the last 10 minutes. Switching, a new recovery
-- code and Start fresh need one, so a device someone else picks up can't do them.
create or replace function public.signed_in_lately()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(max((a ->> 'timestamp')::bigint), 0) > extract(epoch from now())::bigint - 600
  from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a;
$$;
revoke execute on function public.signed_in_lately from public, anon;
grant execute on function public.signed_in_lately to authenticated;

create or replace function public.lock_me()
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  if public.is_deactivated(me) then
    raise exception 'Account deactivated';
  end if;
  -- One change at a time per person, the same lock save_note takes.
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  insert into public.account_locks (user_id) values (me) on conflict (user_id) do nothing;
  return me;
end;
$$;
revoke execute on function public.lock_me from public, anon, authenticated;

create or replace function public.need_fresh_code()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.signed_in_lately() then
    raise exception 'Type an email code first';
  end if;
end;
$$;
revoke execute on function public.need_fresh_code from public, anon, authenticated;

-- Chose Open, the way sync worked before. Never turns a Private Account open: that is start_open.
create or replace function public.choose_open()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
begin
  update public.account_locks set kind = 'open', updated_at = now()
    where user_id = me and kind in ('none', 'open');
end;
$$;
revoke execute on function public.choose_open from public, anon;
grant execute on function public.choose_open to authenticated;

-- Starts locking everything with a new key. The device then saves every neote again, locked,
-- and calls finish_switch.
create or replace function public.start_private(new_key_id text, wrapped text, sealed text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
  current text;
begin
  perform public.need_fresh_code();
  select l.kind into current from public.account_locks l where l.user_id = me;
  if current not in ('none', 'open') then
    raise exception 'Finish the switch that is running first';
  end if;
  update public.account_locks
    set kind = 'to_private', key_id = new_key_id, wrapped_key = wrapped, sealed_kind = sealed,
      updated_at = now()
    where user_id = me;
  -- Devices approved for an older key can't open the new one.
  delete from public.devices where user_id = me;
  update public.device_requests set status = 'cancelled' where user_id = me and status = 'open';
end;
$$;
revoke execute on function public.start_private from public, anon;
grant execute on function public.start_private to authenticated;

-- Starts saving every neote readable again. Only a device holding the key can make `sealed`.
create or replace function public.start_open(sealed text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
  current text;
begin
  perform public.need_fresh_code();
  select l.kind into current from public.account_locks l where l.user_id = me;
  if current <> 'private' then
    raise exception 'Finish the switch that is running first';
  end if;
  update public.account_locks
    set kind = 'to_open', wrapped_key = null, sealed_kind = sealed, updated_at = now()
    where user_id = me;
  update public.device_requests set status = 'cancelled' where user_id = me and status = 'open';
end;
$$;
revoke execute on function public.start_open from public, anon;
grant execute on function public.start_open to authenticated;

-- Ends a switch, but only once no neote is left in the old form. Returns the account type.
create or replace function public.finish_switch(sealed text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
  lock public.account_locks;
begin
  select * into lock from public.account_locks l where l.user_id = me;
  if lock.kind = 'to_private' and not exists (
    select 1 from public.notes n where n.user_id = me and n.data is not null
      and ((n.data ->> 'enc') is distinct from '1' or (n.data ->> 'keyId') is distinct from lock.key_id)
  ) then
    update public.account_locks set kind = 'private', sealed_kind = sealed, updated_at = now()
      where user_id = me;
    return 'private';
  end if;
  if lock.kind = 'to_open' and not exists (
    select 1 from public.notes n where n.user_id = me and (n.data ->> 'enc') = '1'
  ) then
    -- The key is kept with the record, so devices still holding it can check that it is open.
    update public.account_locks set kind = 'open', sealed_kind = sealed, updated_at = now()
      where user_id = me;
    delete from public.devices where user_id = me;
    return 'open';
  end if;
  return lock.kind;
end;
$$;
revoke execute on function public.finish_switch from public, anon;
grant execute on function public.finish_switch to authenticated;

-- "Get a new recovery code": the same key, locked with a new code. The old code stops working.
create or replace function public.set_recovery(for_key text, wrapped text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
begin
  perform public.need_fresh_code();
  update public.account_locks set wrapped_key = wrapped, updated_at = now()
    where user_id = me and kind = 'private' and key_id = for_key;
  if not found then
    raise exception 'The account type changed meanwhile';
  end if;
end;
$$;
revoke execute on function public.set_recovery from public, anon;
grant execute on function public.set_recovery to authenticated;

-- Deletes the locked online neotes for good, when nobody has the key or the code any more.
-- Neotes on the devices stay there. The account type is chosen again.
create or replace function public.start_fresh()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
  top bigint;
begin
  perform public.need_fresh_code();
  select coalesce(max(n.rev), 0) into top from public.notes n where n.user_id = me;
  delete from public.notes where user_id = me;
  update public.account_locks
    set kind = 'none', key_id = null, wrapped_key = null, sealed_kind = null,
      rev_floor = greatest(rev_floor, top), updated_at = now()
    where user_id = me;
  delete from public.devices where user_id = me;
  update public.device_requests set status = 'cancelled' where user_id = me and status = 'open';
end;
$$;
revoke execute on function public.start_fresh from public, anon;
grant execute on function public.start_fresh to authenticated;

-- A device that opened the account with the recovery code, or the one that made the key.
create or replace function public.add_device(device uuid, device_label text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
begin
  insert into public.devices (user_id, id, label) values (me, device, left(device_label, 60))
    on conflict (user_id, id) do update set label = excluded.label, approved_at = now();
end;
$$;
revoke execute on function public.add_device from public, anon;
grant execute on function public.add_device to authenticated;

create or replace function public.forget_device(device uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.devices where user_id = (select auth.uid()) and id = device;
$$;
revoke execute on function public.forget_device from public, anon;
grant execute on function public.forget_device to authenticated;

-- An open request of this person, not older than 10 minutes, or nothing.
create or replace function public.open_request(request uuid)
returns public.device_requests
language sql stable security definer set search_path = ''
as $$
  select * from public.device_requests r
    where r.id = request and r.user_id = (select auth.uid()) and r.status = 'open'
      and r.created_at > now() - interval '10 minutes';
$$;
revoke execute on function public.open_request from public, anon, authenticated;

-- Step 1, on the new device: asks, with only a hash of its key. Cancels any older request.
create or replace function public.request_device(device uuid, device_label text, commit_hash text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
  made uuid;
begin
  if (select l.kind from public.account_locks l where l.user_id = me) not in ('private', 'to_private') then
    raise exception 'This account is not private';
  end if;
  update public.device_requests set status = 'cancelled' where user_id = me and status = 'open';
  insert into public.device_requests (user_id, device_id, label, commitment)
    values (me, device, left(device_label, 60), left(commit_hash, 100))
    returning id into made;
  return made;
end;
$$;
revoke execute on function public.request_device from public, anon;
grant execute on function public.request_device to authenticated;

-- Step 2, on an approved device: its own one-time key. The first device to answer is the one
-- where the person types the number.
create or replace function public.answer_request(request uuid, public_key text, nonce text, device uuid, device_label text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
begin
  update public.device_requests r
    set old_key = left(public_key, 200), old_nonce = left(nonce, 100), answered_by = device,
      old_label = left(device_label, 60)
    where r.id = (select o.id from public.open_request(request) o) and r.old_key is null
      and r.device_id <> device;
  return found;
end;
$$;
revoke execute on function public.answer_request from public, anon;
grant execute on function public.answer_request to authenticated;

-- Step 3, on the new device: shows its key, now that the other one can't be changed.
create or replace function public.reveal_request(request uuid, public_key text, nonce text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
begin
  update public.device_requests r
    set new_key = left(public_key, 200), new_nonce = left(nonce, 100)
    where r.id = (select o.id from public.open_request(request) o)
      and r.old_key is not null and r.new_key is null;
  return found;
end;
$$;
revoke execute on function public.reveal_request from public, anon;
grant execute on function public.reveal_request to authenticated;

-- Step 4, on the approved device, after the person typed the right number.
create or replace function public.approve_request(request uuid, for_key text, wrapped text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
  asked public.device_requests;
begin
  select * into asked from public.open_request(request);
  if asked.id is null or asked.new_key is null
    or (select l.key_id from public.account_locks l where l.user_id = me) is distinct from for_key then
    return false;
  end if;
  update public.device_requests set status = 'approved', key_id = for_key, wrapped_key = wrapped
    where id = asked.id;
  insert into public.devices (user_id, id, label) values (me, asked.device_id, asked.label)
    on conflict (user_id, id) do update set label = excluded.label, approved_at = now();
  return true;
end;
$$;
revoke execute on function public.approve_request from public, anon;
grant execute on function public.approve_request to authenticated;

-- A wrong number typed on the approved device. Returns the tries left; 0 cancels the request.
create or replace function public.wrong_number(request uuid)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := public.lock_me();
  tries int;
begin
  update public.device_requests r set wrong_tries = r.wrong_tries + 1,
      status = case when r.wrong_tries + 1 >= 3 then 'cancelled' else 'open' end
    where r.id = (select o.id from public.open_request(request) o)
    returning r.wrong_tries into tries;
  return greatest(0, 3 - coalesce(tries, 3));
end;
$$;
revoke execute on function public.wrong_number from public, anon;
grant execute on function public.wrong_number to authenticated;

create or replace function public.cancel_request(request uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.device_requests set status = 'cancelled'
    where id = request and user_id = (select auth.uid()) and status = 'open';
$$;
revoke execute on function public.cancel_request from public, anon;
grant execute on function public.cancel_request to authenticated;

-- save_note, as in admin.sql, and it refuses a neote in the wrong form for the account type: a
-- Private Account takes only neotes locked with its current key, so an older version of Neotes
-- can't put readable ones back. While switching it takes both.
create or replace function public.save_note(note_id uuid, note jsonb, base_rev bigint)
returns table (saved boolean, rev bigint, data jsonb)
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  existing public.notes;
  lock public.account_locks;
  locked boolean := coalesce(note ->> 'enc', '') = '1';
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

  select * into lock from public.account_locks l where l.user_id = me;
  if note is not null then
    if coalesce(lock.kind, 'none') = 'private' and not (locked and (note ->> 'keyId') = lock.key_id) then
      raise exception 'Private Account: this neote must be encrypted';
    end if;
    if coalesce(lock.kind, 'none') in ('none', 'open') and locked then
      raise exception 'Open Account: this neote must not be encrypted';
    end if;
    if lock.kind in ('to_private', 'to_open') and locked and (note ->> 'keyId') is distinct from lock.key_id then
      raise exception 'Encrypted with an old key';
    end if;
  end if;

  select * into existing from public.notes n where n.user_id = me and n.id = note_id;
  if coalesce(existing.rev, 0) <> base_rev then
    return query select false, coalesce(existing.rev, 0), existing.data;
    return;
  end if;

  select greatest(coalesce(max(n.rev), 0), coalesce(lock.rev_floor, 0)) + 1 into next_rev
    from public.notes n where n.user_id = me;
  insert into public.notes as n (user_id, id, data, rev)
    values (me, note_id, note, next_rev)
    on conflict (user_id, id) do update set data = excluded.data, rev = excluded.rev;
  return query select true, next_rev, null::jsonb;
end;
$$;

-- The admin dashboard shows the account type, but can't change it. The return type changes, so
-- the function is made again.
drop function if exists public.admin_people();
create function public.admin_people()
returns table (
  id uuid, email text, name text, joined timestamptz, last_active timestamptz,
  deactivated boolean, admin boolean, account text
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
      exists (select 1 from public.admins a where a.user_id = u.id),
      coalesce(l.kind, 'none')
    from auth.users u
    left join public.people p on p.user_id = u.id
    left join public.account_locks l on l.user_id = u.id
    order by u.created_at;
end;
$$;
revoke execute on function public.admin_people from public, anon;
grant execute on function public.admin_people to authenticated;
