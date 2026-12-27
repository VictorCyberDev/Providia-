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

-- Rollback: intentionally no-op. Reverting this backfill would erase country values
-- that the person explicitly selected; future corrections are made through the profile flow.
