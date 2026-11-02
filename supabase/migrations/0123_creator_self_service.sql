-- Creator self-service remains human-approved. A signed-in user may apply once;
-- only an admin can make the creator active or set a non-zero commission rate.

begin;

alter table public.creators
  drop constraint if exists creators_status_check;

alter table public.creators
  add constraint creators_status_check
  check (status = any (array['prospect'::text, 'invited'::text, 'applied'::text, 'active'::text, 'paused'::text, 'rejected'::text]));

-- One creator identity per Providia account. Existing production data has no
-- duplicate non-null user_id values, so this is additive and deterministic.
create unique index if not exists creators_user_id_unique
  on public.creators (user_id)
  where user_id is not null;

commit;
