-- 0117_plus_source_values: allow the entitlement sources the commercial-truth model distinguishes. A superset of the existing values, so no row changes.
-- Rollback: re-add the check with ('paid','referral','admin','trial') after confirming no row uses the new values.
alter table public.profiles drop constraint if exists profiles_plus_source_check;
alter table public.profiles add constraint profiles_plus_source_check check (plus_source in ('paid', 'referral', 'admin', 'trial', 'sponsored', 'promotion', 'ambassador', 'creator'));
