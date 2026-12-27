-- 20261227220000_profile_country_confirmation.sql
-- Copy only legacy country values that the person explicitly selected.
-- IP-derived values are suggestions and are deliberately excluded until the person confirms them.
update public.profiles as p
set country = upper(btrim(us.state #>> '{profile,country}'))
from public.user_state as us
where us.user_id = p.id
  and coalesce(us.state #>> '{profile,countrySource}', '') = 'manual'
  and upper(btrim(coalesce(us.state #>> '{profile,country}', ''))) ~ '^[A-Z]{2}$'
  and coalesce(nullif(btrim(p.country), ''), '') = '';

-- Authenticated users do not have direct UPDATE on profiles. Expose one narrow,
-- identity-bound operation rather than granting broad table mutation.
create or replace function public.profile_set_confirmed_country(p_country text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
  v_country text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'profile:auth_required' using errcode = '42501';
  end if;

  v_country := upper(btrim(coalesce(p_country, '')));
  if v_country !~ '^[A-Z]{2}$' then
    raise exception 'profile:invalid_country' using errcode = '22023';
  end if;

  update public.profiles
     set country = v_country
   where id = v_user_id;

  if not found then
    raise exception 'profile:not_found' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.profile_set_confirmed_country(text) from public, anon;
grant execute on function public.profile_set_confirmed_country(text) to authenticated;

-- Rollback: intentionally no-op for the backfill; reverting it would erase values
-- that people explicitly selected. If the RPC is ever retired, revoke its EXECUTE
-- grant and drop it only after all deployed clients stop calling it.
