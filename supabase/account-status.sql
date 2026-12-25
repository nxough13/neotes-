-- Lets the app tell people when their account was deactivated or removed. Run once, after
-- admin.sql: Supabase dashboard > SQL Editor > paste > Run. Running it again is fine.

-- 'active', 'deactivated', or 'removed' (the account was deleted, though the device still holds
-- a sign-in from before). Also notes when the person was last active, for the admin page.
create or replace function public.account_status()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  if not exists (select 1 from auth.users u where u.id = me) then
    return 'removed';
  end if;
  if public.is_deactivated(me) then
    return 'deactivated';
  end if;
  insert into public.people as p (user_id) values (me)
    on conflict (user_id) do update set last_active = now()
    where p.last_active < now() - interval '5 minutes';
  return 'active';
end;
$$;
revoke execute on function public.account_status from public, anon;
grant execute on function public.account_status to authenticated;
