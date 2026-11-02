-- Creator self-service remains human-approved. A signed-in user may apply once;
-- only an admin can make the creator active or set a non-zero commission rate.
-- Applications use the existing `prospect` state so the admin workflow and
-- status constraint remain unchanged.

begin;

-- One creator identity per Providia account. Existing production data has no
-- duplicate non-null user_id values, so this is additive and deterministic.
create unique index if not exists creators_user_id_unique
  on public.creators (user_id)
  where user_id is not null;

commit;
