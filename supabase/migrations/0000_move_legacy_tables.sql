-- Earlier, empty tables from a first attempt were moved out of the public API into "legacy" (nothing deleted).
create schema if not exists legacy;
revoke all on schema legacy from anon, authenticated;
alter table if exists public.user_opportunities set schema legacy;
alter table if exists public.notifications_log set schema legacy;
alter table if exists public.documents set schema legacy;
alter table if exists public.templates set schema legacy;
alter table if exists public.opportunities set schema legacy;
alter table if exists public.users set schema legacy;
alter table if exists legacy.user_opportunities enable row level security;
alter table if exists legacy.notifications_log enable row level security;
alter table if exists legacy.documents enable row level security;
alter table if exists legacy.templates enable row level security;
alter table if exists legacy.opportunities enable row level security;
alter table if exists legacy.users enable row level security;
