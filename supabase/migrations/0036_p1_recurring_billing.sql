-- 0036_p1_recurring_billing: EXPAND step for recurring Plus. Additive only; nothing existing is altered or dropped.
--
-- Separates PAYMENT (public.payments, unchanged), SUBSCRIPTION (billing_subscriptions) and ENTITLEMENT
-- (derived from paid_through here and profiles.paid_until; no stored "is plus" flag is added).
-- Existing prepaid users keep profiles.paid_until untouched. Nobody is enrolled in recurring billing by this migration.
--
-- Status: written in P1, NOT applied to production. Apply only after the Paystack adapter is verified against the
-- provider's official documentation and a test-mode acceptance run (see docs/BILLING_RECURRING.md).
--
-- Rollback: drop table public.billing_webhook_events; drop table public.billing_subscriptions; drop table public.billing_plans;

create table if not exists public.billing_plans (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'paystack',
  provider_plan_code text not null,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  interval text not null check (interval in ('monthly', 'annually')),
  environment text not null default 'live' check (environment in ('live', 'test')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (provider, environment, provider_plan_code)
);

create table if not exists public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete restrict,
  plan_id uuid not null references public.billing_plans (id),
  provider text not null default 'paystack',
  provider_subscription_code text,
  provider_customer_code text,
  status text not null default 'pending' check (status in ('pending', 'active', 'non_renewing', 'past_due', 'canceled', 'expired')),
  paid_through timestamptz,
  next_renewal_at timestamptz,
  last_event_at timestamptz,
  consent_at timestamptz not null,           -- explicit recurring consent captured at checkout
  consent_text_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists billing_subscriptions_provider_code on public.billing_subscriptions (provider, provider_subscription_code) where provider_subscription_code is not null;
-- At most one non-terminal subscription per person.
create unique index if not exists billing_subscriptions_one_open_per_user on public.billing_subscriptions (user_id) where status in ('pending', 'active', 'non_renewing', 'past_due');
create index if not exists billing_subscriptions_user on public.billing_subscriptions (user_id);

-- Idempotency + audit ledger. event_key is derived from the verified provider event; a duplicate delivery hits the unique key.
create table if not exists public.billing_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'paystack',
  environment text not null default 'live',
  event_key text not null,
  event_type text not null,
  subscription_id uuid references public.billing_subscriptions (id),
  outcome text not null check (outcome in ('applied', 'duplicate', 'stale', 'mismatch', 'unknown_subscription', 'ignored', 'error')),
  occurred_at timestamptz,
  received_at timestamptz not null default now(),
  unique (provider, environment, event_key)
);
create index if not exists billing_webhook_events_received on public.billing_webhook_events (received_at desc);

alter table public.billing_plans enable row level security;
alter table public.billing_subscriptions enable row level security;
alter table public.billing_webhook_events enable row level security;

-- A person may read only their own subscription row. All writes are server-side (service role).
drop policy if exists billing_subscriptions_own_read on public.billing_subscriptions;
create policy billing_subscriptions_own_read on public.billing_subscriptions for select to authenticated using (user_id = (select auth.uid()));
-- billing_plans and billing_webhook_events: no client policies (service role only). Card data is never stored.
