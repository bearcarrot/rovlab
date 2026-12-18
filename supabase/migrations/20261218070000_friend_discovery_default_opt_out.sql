-- Find Your Friend: discoverable by default, with explicit user opt-out.
-- Preserve existing preferences (including any intentional opt-outs).
alter table public.friend_preferences
  alter column is_discoverable set default true;

insert into public.friend_preferences (user_id, is_discoverable)
select p.id, true
from public.profiles p
where p.account_status = 'active'
  and nullif(btrim(p.display_name), '') is not null
on conflict (user_id) do nothing;

-- Ensure newly created or newly eligible profiles can be discovered without
-- requiring the owner to visit Find Your Friend first.
create or replace function private.ensure_friend_preferences_for_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.account_status = 'active'
    and nullif(btrim(new.display_name), '') is not null then
    insert into public.friend_preferences (user_id, is_discoverable)
    values (new.id, true)
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function private.ensure_friend_preferences_for_profile()
  from public, anon, authenticated;

drop trigger if exists profiles_friend_preferences_discoverable on public.profiles;
create trigger profiles_friend_preferences_discoverable
  after insert or update of account_status, display_name
  on public.profiles
  for each row
  execute function private.ensure_friend_preferences_for_profile();

notify pgrst, 'reload schema';
