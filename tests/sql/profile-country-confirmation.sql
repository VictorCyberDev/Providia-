-- Country confirmation: only explicitly selected legacy values are backfilled,
-- and authenticated users can update only their own profile through the narrow RPC.
begin;

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-4000-8000-000000000144', 'country-manual-test@example.invalid', '{"full_name":"Manual Country Test"}'::jsonb),
  ('00000000-0000-4000-8000-000000000145', 'country-ip-test@example.invalid', '{"full_name":"IP Country Test"}'::jsonb);

insert into public.user_state (user_id, state)
values
  ('00000000-0000-4000-8000-000000000144', '{"profile":{"country":"NG","countrySource":"manual"}}'::jsonb),
  ('00000000-0000-4000-8000-000000000145', '{"profile":{"country":"US","countrySource":"ip"}}'::jsonb);

-- Replay the exact, idempotent legacy backfill against synthetic rows.
update public.profiles as p
set country = upper(btrim(us.state #>> '{profile,country}'))
from public.user_state as us
where us.user_id = p.id
  and coalesce(us.state #>> '{profile,countrySource}', '') = 'manual'
  and upper(btrim(coalesce(us.state #>> '{profile,country}', ''))) ~ '^[A-Z]{2}$'
  and coalesce(nullif(btrim(p.country), ''), '') = '';

do $$
begin
  if not exists (
    select 1 from public.profiles
    where id = '00000000-0000-4000-8000-000000000144' and country = 'NG'
  ) then
    raise exception 'manual country was not backfilled';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = '00000000-0000-4000-8000-000000000145' and coalesce(country, '') = ''
  ) then
    raise exception 'IP-derived country was incorrectly backfilled';
  end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000144', true);

do $$
begin
  begin
    perform public.profile_set_confirmed_country('USA');
    raise exception 'invalid country code was accepted';
  exception when sqlstate '22023' then
    null;
  end;
end;
$$;

select public.profile_set_confirmed_country('GB');
reset role;

do $$
begin
  if not exists (
    select 1 from public.profiles
    where id = '00000000-0000-4000-8000-000000000144' and country = 'GB'
  ) then
    raise exception 'authenticated country RPC did not update the caller profile';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = '00000000-0000-4000-8000-000000000145' and coalesce(country, '') = ''
  ) then
    raise exception 'country RPC changed a different user profile';
  end if;
  if has_function_privilege('anon', 'public.profile_set_confirmed_country(text)', 'execute') then
    raise exception 'anon unexpectedly has country RPC execute';
  end if;
  if not has_function_privilege('authenticated', 'public.profile_set_confirmed_country(text)', 'execute') then
    raise exception 'authenticated cannot execute country RPC';
  end if;
  if has_table_privilege('authenticated', 'public.profiles', 'update') then
    raise exception 'country confirmation granted broad profile UPDATE';
  end if;
end;
$$;

rollback;
