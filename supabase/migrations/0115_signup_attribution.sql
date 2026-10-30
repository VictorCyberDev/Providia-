-- 0115_signup_attribution: durable first-touch and last-touch attribution per account.
-- Until now the only per-account attribution was referral_attributions (invites). Analytics events are anonymous visitor-days and cannot be tied to a signup.
-- This table is written only by the server (service role) after a signed-in browser submits the touch it recorded; clients cannot read or write it.
-- Historical accounts stay without a row: unknown is a real state and is never back-filled.
-- Rollback: drop table public.signup_attribution;
create table if not exists public.signup_attribution (
  user_id uuid primary key references auth.users (id) on delete cascade,
  first_source text, first_medium text, first_campaign text, first_ref text, first_referrer_host text, first_landing text, first_at timestamptz,
  last_source text, last_medium text, last_campaign text, last_ref text, last_referrer_host text, last_landing text, last_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint signup_attribution_len check (
    coalesce(length(first_source), 0) <= 80 and coalesce(length(first_medium), 0) <= 80 and coalesce(length(first_campaign), 0) <= 80
    and coalesce(length(last_source), 0) <= 80 and coalesce(length(last_medium), 0) <= 80 and coalesce(length(last_campaign), 0) <= 80
    and coalesce(length(first_landing), 0) <= 200 and coalesce(length(last_landing), 0) <= 200)
);
create index if not exists signup_attribution_first_campaign on public.signup_attribution (first_campaign) where first_campaign is not null;
create index if not exists signup_attribution_first_source on public.signup_attribution (first_source) where first_source is not null;
alter table public.signup_attribution enable row level security;
revoke all on public.signup_attribution from anon, authenticated;
