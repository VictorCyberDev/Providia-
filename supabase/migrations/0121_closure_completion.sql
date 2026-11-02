-- 0121_closure_completion: durable lifecycle delivery, onboarding intent persistence,
-- payout evidence and targeted closure indexes. Additive and fail-closed.

alter table public.profiles add column if not exists onboarding_intent text;
do $$ begin
  alter table public.profiles add constraint profiles_onboarding_intent_check
    check (onboarding_intent is null or onboarding_intent in ('today','opportunities','applications','learning','career'));
exception when duplicate_object then null; end $$;
create index if not exists profiles_onboarding_intent_idx on public.profiles (onboarding_intent) where onboarding_intent is not null;

create table if not exists public.lifecycle_message_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recipient text not null check (position('@' in recipient) > 1),
  lifecycle_segment text not null check (length(lifecycle_segment) between 3 and 64),
  subject text not null check (length(subject) between 1 and 180),
  body_text text not null check (length(body_text) between 1 and 2000),
  action_path text check (action_path is null or action_path ~ '^/[A-Za-z0-9_./?=&%-]*$'),
  due_at timestamptz not null default now(),
  status text not null default 'queued' check (status in ('queued','processing','sent','failed','cancelled')),
  idempotency_key text not null unique check (length(idempotency_key) between 8 and 220),
  attempt_count int not null default 0 check (attempt_count >= 0),
  max_attempts int not null default 5 check (max_attempts between 1 and 10),
  claimed_at timestamptz,
  sent_at timestamptz,
  last_error text check (last_error is null or length(last_error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'sent' and sent_at is not null) or status <> 'sent')
);
create index if not exists lifecycle_message_queue_ready_idx on public.lifecycle_message_queue (due_at, created_at) where status = 'queued';
create index if not exists lifecycle_message_queue_user_idx on public.lifecycle_message_queue (user_id, created_at desc);
alter table public.lifecycle_message_queue enable row level security;
revoke all on public.lifecycle_message_queue from anon, authenticated;

create or replace function public.claim_lifecycle_messages(p_limit int default 50)
returns setof public.lifecycle_message_queue
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return query
  with picked as (
    select id
    from public.lifecycle_message_queue
    where status = 'queued' and due_at <= now()
    order by due_at, created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 50), 100))
  )
  update public.lifecycle_message_queue q
  set status = 'processing', claimed_at = now(), attempt_count = q.attempt_count + 1, updated_at = now()
  from picked
  where q.id = picked.id
  returning q.*;
end;
$$;
revoke all on function public.claim_lifecycle_messages(int) from public, anon, authenticated;
grant execute on function public.claim_lifecycle_messages(int) to service_role;

alter table public.commission_ledger add column if not exists payout_reference text;
alter table public.commission_ledger add column if not exists paid_at timestamptz;
alter table public.commission_ledger add column if not exists paid_by text;
do $$ begin
  alter table public.commission_ledger add constraint commission_paid_evidence_check
    check (state <> 'paid' or (payout_reference is not null and paid_at is not null));
exception when duplicate_object then null; end $$;
create unique index if not exists commission_ledger_payout_reference_uq on public.commission_ledger (payout_reference) where payout_reference is not null;
create index if not exists commission_ledger_state_created_idx on public.commission_ledger (state, created_at desc);
create index if not exists ambassadors_status_country_idx on public.ambassadors (status, country);
create index if not exists creators_status_country_idx on public.creators (status, country);

-- Run lifecycle delivery every four hours, offset from other collector jobs.
select cron.unschedule(jobid) from cron.job where jobname = 'lifecycle-messages';
select cron.schedule('lifecycle-messages', '17 */4 * * *', $$select private.call_collector('lifecycle')$$);
