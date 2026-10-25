-- M22 Distribution Compiler: extends growth_distribution_jobs / growth_distribution_results (M18) additively.
--
-- Job lifecycle for jobs with worker_kind = 'authority' (jobs created by the M18 operator verbs keep worker_kind = 'operator' and
-- the old statuses, and are never touched by the distribution worker):
--   scheduled -> claimed -> sent | exported | skipped
--                        -> retry_wait (retryable failure, bounded by max_attempts, exponential backoff) -> claimed ...
--                        -> dead_letter (retries exhausted or permanent failure)
--   claimed with an expired lease -> indeterminate (the worker died; whether it sent is unknown, so it is NEVER retried automatically)
--   'sent' means a provider accepted it. 'exported' means a ready-to-send payload was produced and nothing was sent.
-- Idempotency: idempotency_key = sha256(version | channel | segment | slot), unique. Per-recipient fan-out (email) is guarded by
-- distribution_deliveries, so a retried job never sends to the same recipient twice.
-- Rollback: drop table distribution_deliveries; drop the added columns/indexes; restore the original check constraints and the
-- original unique constraint on growth_distribution_jobs; drop functions in 0073.

alter table public.growth_distribution_jobs drop constraint growth_distribution_jobs_channel_check;
alter table public.growth_distribution_jobs add constraint growth_distribution_jobs_channel_check
  check (channel in ('web', 'x', 'linkedin', 'whatsapp', 'telegram', 'email_newsletter', 'partner', 'other', 'email', 'social'));
alter table public.growth_distribution_jobs drop constraint growth_distribution_jobs_status_check;
alter table public.growth_distribution_jobs add constraint growth_distribution_jobs_status_check
  check (status in ('queued', 'claimed', 'sent', 'failed', 'cancelled', 'scheduled', 'retry_wait', 'exported', 'skipped', 'dead_letter', 'indeterminate'));

alter table public.growth_distribution_jobs
  add column worker_kind text not null default 'operator' check (worker_kind in ('operator', 'authority')),
  add column audience_segment text not null default 'all' check (audience_segment ~ '^[a-z0-9][a-z0-9_.-]{0,59}$'),
  add column schedule_slot text not null default '' check (length(schedule_slot) <= 40),
  add column idempotency_key text check (idempotency_key is null or idempotency_key ~ '^[0-9a-f]{64}$'),
  add column max_attempts int not null default 5 check (max_attempts between 1 and 10),
  add column next_attempt_at timestamptz,
  add column claimed_by text,
  add column claimed_at timestamptz,
  add column lease_until timestamptz,
  add column last_error text check (last_error is null or length(last_error) <= 1000),
  add column external_id text check (external_id is null or length(external_id) <= 300),
  add column publication_state text not null default 'unpublished' check (publication_state in ('unpublished', 'published', 'exported', 'not_applicable')),
  add column dead_lettered_at timestamptz,
  add check (status <> 'claimed' or (claimed_by is not null and lease_until is not null)),
  add check (status <> 'dead_letter' or dead_lettered_at is not null),
  add check (worker_kind <> 'authority' or (idempotency_key is not null and schedule_slot <> ''));
create unique index distribution_jobs_idempotency on public.growth_distribution_jobs (idempotency_key) where idempotency_key is not null;
create index distribution_jobs_claimable on public.growth_distribution_jobs (scheduled_for, id) where worker_kind = 'authority' and status in ('scheduled', 'retry_wait');
create index distribution_jobs_leases on public.growth_distribution_jobs (lease_until) where status = 'claimed';

-- Two segments (or two slots created in the same minute) may legitimately share a channel and scheduled_for, so the M18 uniqueness
-- gains the segment and the slot. Operator jobs keep audience_segment 'all' and schedule_slot '', so their behaviour is unchanged.
-- (growth_api_enqueue_distribution_job is re-created in 0073 with the matching ON CONFLICT target.)
alter table public.growth_distribution_jobs drop constraint growth_distribution_jobs_content_version_id_channel_schedul_key;
alter table public.growth_distribution_jobs add constraint growth_distribution_jobs_version_channel_when_segment_key
  unique (content_version_id, channel, scheduled_for, audience_segment, schedule_slot);

alter table public.growth_distribution_results drop constraint growth_distribution_results_outcome_check;
alter table public.growth_distribution_results add constraint growth_distribution_results_outcome_check
  check (outcome in ('sent', 'failed', 'metrics', 'exported', 'skipped', 'retry'));
alter table public.growth_distribution_results add column attempt int check (attempt is null or attempt >= 1);
-- One terminal-or-retry record per attempt: a replayed completion cannot write a second 'sent'.
create unique index distribution_results_attempt on public.growth_distribution_results (job_id, attempt) where attempt is not null;

create table public.distribution_deliveries (
  job_id uuid not null references public.growth_distribution_jobs (id),
  recipient_ref text not null check (length(recipient_ref) between 1 and 120),
  state text not null check (state in ('reserved', 'sent', 'failed', 'skipped')),
  reason text check (reason is null or length(reason) <= 200),
  external_id text,
  updated_at timestamptz not null default now(),
  primary key (job_id, recipient_ref)
);

alter table public.distribution_deliveries enable row level security;
revoke all on table public.distribution_deliveries from public, anon, authenticated;
grant select, insert, update on table public.distribution_deliveries to service_role;
