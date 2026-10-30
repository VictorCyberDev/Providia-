-- 0118_global_pricing: one server-side price book, and payment rows that say what was charged and under which price version.
-- Additive. amount_kobo stays (it equals amount_minor for every currency; the name is historical) so existing functions keep working.
-- Only the NGN row is enabled: it is the price that already exists. Rows for other currencies are PROPOSALS, disabled, derived from the NGN
-- base at the stored rate; enabling one in Admin is a deliberate commercial decision and also needs that currency enabled on the payment provider account.
-- Rollback: drop table public.price_book; alter table public.payments drop column amount_minor, drop column price_version, drop column commercial_market;
--           alter table public.plus_surface_events drop column market, drop column currency, drop column price_version; restore the old event check.

create table if not exists public.price_book (
  id uuid primary key default gen_random_uuid(),
  plan text not null default 'plus' check (plan in ('plus')),
  market text not null default '*' check (market = '*' or market ~ '^[A-Z]{2}$'),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  monthly_minor bigint not null check (monthly_minor > 0),
  annual_discount_bps int not null default 0 check (annual_discount_bps between 0 and 5000),
  provider text not null default 'paystack',
  billing_mode text not null default 'one_time_term' check (billing_mode in ('one_time_term', 'subscription')),
  enabled boolean not null default false,
  effective_from timestamptz not null default now(),
  effective_until timestamptz,
  price_version text not null,
  experiment_id text,
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (effective_until is null or effective_until > effective_from),
  unique (plan, market, currency, price_version)
);
create index if not exists price_book_lookup on public.price_book (plan, enabled, market, currency);
alter table public.price_book enable row level security;
revoke all on public.price_book from anon, authenticated;

alter table public.payments add column if not exists amount_minor bigint;
alter table public.payments add column if not exists price_version text;
alter table public.payments add column if not exists commercial_market text check (commercial_market is null or commercial_market ~ '^[A-Z]{2}$');
update public.payments set amount_minor = amount_kobo where amount_minor is null;

alter table public.plus_surface_events add column if not exists market text check (market is null or market ~ '^[A-Z]{2}$');
alter table public.plus_surface_events add column if not exists currency text check (currency is null or currency ~ '^[A-Z]{3}$');
alter table public.plus_surface_events add column if not exists price_version text check (price_version is null or length(price_version) <= 40);
alter table public.plus_surface_events drop constraint if exists plus_surface_events_event_check;
alter table public.plus_surface_events add constraint plus_surface_events_event_check check (event in ('price_view', 'upgrade_impression', 'upgrade_clicked', 'checkout_started', 'checkout_completed', 'payment_verified'));

insert into public.price_book (market, currency, monthly_minor, enabled, price_version, note) values
  ('*', 'NGN', 550000, true,  'v1', 'Existing Plus price, 5,500 naira a month.'),
  ('*', 'USD', 449,    false, 'v1', 'PROPOSAL: NGN base at 1334.30 NGN/USD (rates 2026-10-26) = 4.12, rounded up to a price point.'),
  ('*', 'GBP', 349,    false, 'v1', 'PROPOSAL: NGN base at 0.7478 GBP/USD (rates 2026-10-26) = 3.08, rounded up to a price point.'),
  ('*', 'EUR', 399,    false, 'v1', 'PROPOSAL: NGN base at 0.8921 EUR/USD (rates 2026-10-26) = 3.68, rounded up to a price point.'),
  ('*', 'CAD', 599,    false, 'v1', 'PROPOSAL: NGN base converted at 2026-10-26 rates = 5.77, rounded up to a price point.'),
  ('*', 'AUD', 599,    false, 'v1', 'PROPOSAL: NGN base converted at 2026-10-26 rates = 5.86, rounded up to a price point.'),
  ('*', 'INR', 39900,  false, 'v1', 'PROPOSAL: NGN base converted at 2026-10-26 rates = 392, rounded up to a price point.'),
  ('*', 'GHS', 4900,   false, 'v1', 'PROPOSAL: NGN base converted at 2026-10-26 rates = 47.9, rounded up to a price point.'),
  ('*', 'KES', 54900,  false, 'v1', 'PROPOSAL: NGN base converted at 2026-10-26 rates = 535, rounded up to a price point.'),
  ('*', 'ZAR', 6900,   false, 'v1', 'PROPOSAL: NGN base converted at 2026-10-26 rates = 68.4, rounded up to a price point.')
on conflict (plan, market, currency, price_version) do nothing;
