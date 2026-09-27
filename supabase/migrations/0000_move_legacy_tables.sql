-- Earlier, empty tables from a first attempt were moved out of the public API into "legacy" (nothing deleted).
create schema if not exists legacy;
revoke all on schema legacy from anon, authenticated;
alter table public.user_opportunities set schema legacy;
alter table public.notifications_log set schema legacy;
alter table public.documents set schema legacy;
alter table public.templates set schema legacy;
alter table public.opportunities set schema legacy;
alter table public.users set schema legacy;
alter table legacy.user_opportunities enable row level security;
alter table legacy.notifications_log enable row level security;
alter table legacy.documents enable row level security;
alter table legacy.templates enable row level security;
alter table legacy.opportunities enable row level security;
alter table legacy.users enable row level security;
