-- M22 Distribution Compiler: queue functions. All SECURITY DEFINER, pinned search_path, EXECUTE for service_role only.
-- Concurrency: distribution_claim selects due jobs FOR UPDATE SKIP LOCKED, so two workers never claim the same job.
-- Never double-send: the idempotency key is unique, a claim is owned by one worker (completion checks the owner), a worker that
-- dies mid-send leaves a lease that expires into 'indeterminate' (never auto-retried), and per-recipient sends are reserved first.
-- Rollback: drop the functions below and restore growth_api_enqueue_distribution_job from 0069.

-- sha256(version | channel | segment | slot). The TypeScript twin (src/domain/distribution/idempotency.ts) must give identical output;
-- both are pinned to the same test vector.
create or replace function public.distribution_idempotency_key(p_version uuid, p_channel text, p_segment text, p_slot text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(p_version::text || '|' || p_channel || '|' || p_segment || '|' || p_slot, 'UTF8')), 'hex')
$$;

-- Exponential backoff, bounded: 60s, 120s, 240s ... capped at 6 hours. attempt is the number of the attempt that just failed (1-based).
create or replace function public.distribution_backoff_seconds(p_attempt int) returns int
language sql immutable set search_path = public, pg_temp as $$
  select least(60 * (2 ^ greatest(least(p_attempt, 20) - 1, 0))::int, 21600)
$$;

create or replace function public.distribution_enqueue(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ver uuid := (p->>'content_version_id')::uuid; v_channel text := p->>'channel'; v_segment text := coalesce(p->>'audience_segment', 'all');
  v_slot text := p->>'schedule_slot'; v_status text; v_key text; v_id uuid; v_created boolean := true; v_when timestamptz;
begin
  if v_ver is null or v_channel is null or v_slot is null then raise exception 'distribution:missing_field' using errcode = 'P0001'; end if;
  if v_channel not in ('web', 'email', 'whatsapp', 'telegram', 'social') then raise exception 'distribution:bad_channel' using errcode = 'P0001'; end if;
  if jsonb_typeof(coalesce(p->'payload', '{}'::jsonb)) <> 'object' then raise exception 'distribution:bad_payload' using errcode = 'P0001'; end if;
  select status into v_status from growth_content_versions where id = v_ver;
  if v_status is null then raise exception 'distribution:not_found' using errcode = 'P0001'; end if;
  if v_status not in ('approved', 'published') then raise exception 'distribution:content_not_approved' using errcode = 'P0001'; end if;
  v_key := distribution_idempotency_key(v_ver, v_channel, v_segment, v_slot);
  v_when := coalesce((p->>'scheduled_for')::timestamptz, date_trunc('minute', now()));
  insert into growth_distribution_jobs (content_version_id, channel, status, scheduled_for, payload, worker_kind, audience_segment, schedule_slot, idempotency_key,
                                        max_attempts, publication_state)
  values (v_ver, v_channel, 'scheduled', v_when, coalesce(p->'payload', '{}'::jsonb), 'authority', v_segment, v_slot, v_key,
          coalesce((p->>'max_attempts')::int, 5), 'unpublished')
  on conflict (idempotency_key) where idempotency_key is not null do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from growth_distribution_jobs where idempotency_key = v_key;
    v_created := false;
  end if;
  return jsonb_build_object('jobId', v_id, 'created', v_created, 'idempotencyKey', v_key);
end $$;

-- Claim up to p_limit due jobs for one worker. Expired leases are first moved to 'indeterminate' (see 0072), never re-run.
create or replace function public.distribution_claim(p_worker text, p_limit int default 10, p_lease_seconds int default 300) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_rows jsonb;
begin
  if p_worker is null or length(p_worker) not between 1 and 80 then raise exception 'distribution:bad_worker' using errcode = 'P0001'; end if;
  update growth_distribution_jobs
     set status = 'indeterminate', last_error = 'lease expired while claimed: the delivery outcome is unknown, so it is not retried automatically', updated_at = now(),
         claimed_by = null, lease_until = null
   where worker_kind = 'authority' and status = 'claimed' and lease_until < now();
  with due as (
    select id from growth_distribution_jobs
     where worker_kind = 'authority' and status in ('scheduled', 'retry_wait') and scheduled_for <= now() and coalesce(next_attempt_at, scheduled_for) <= now()
     order by scheduled_for, id
     limit greatest(least(coalesce(p_limit, 10), 100), 1)
     for update skip locked
  ), upd as (
    update growth_distribution_jobs j
       set status = 'claimed', claimed_by = p_worker, claimed_at = now(), lease_until = now() + make_interval(secs => greatest(least(coalesce(p_lease_seconds, 300), 3600), 30)),
           attempts = j.attempts + 1, updated_at = now()
      from due where j.id = due.id
    returning j.id, j.content_version_id, j.channel, j.audience_segment, j.schedule_slot, j.payload, j.attempts, j.max_attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'contentVersionId', content_version_id, 'channel', channel, 'audienceSegment', audience_segment,
                                               'scheduleSlot', schedule_slot, 'payload', payload, 'attempt', attempts, 'maxAttempts', max_attempts) order by id), '[]'::jsonb)
    into v_rows from upd;
  return v_rows;
end $$;

-- A worker completes only a job it still owns. outcome: sent (a provider accepted it), exported (payload produced, nothing sent), skipped.
create or replace function public.distribution_complete(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_job uuid := (p->>'job_id')::uuid; v_out text := p->>'outcome'; j record;
begin
  if v_out not in ('sent', 'exported', 'skipped') then raise exception 'distribution:bad_outcome' using errcode = 'P0001'; end if;
  select * into j from growth_distribution_jobs where id = v_job and worker_kind = 'authority' for update;
  if j.id is null then raise exception 'distribution:not_found' using errcode = 'P0001'; end if;
  if j.status <> 'claimed' or j.claimed_by is distinct from p->>'worker' then raise exception 'distribution:not_claimed' using errcode = 'P0001'; end if;
  insert into growth_distribution_results (job_id, outcome, external_ref, metrics, error, attempt)
  values (v_job, v_out, nullif(p->>'external_id', ''), coalesce(p->'metrics', '{}'::jsonb), null, j.attempts);
  update growth_distribution_jobs
     set status = v_out, external_id = nullif(p->>'external_id', ''), last_error = null, claimed_by = null, lease_until = null, updated_at = now(),
         publication_state = case v_out when 'sent' then 'published' when 'exported' then 'exported' else 'not_applicable' end
   where id = v_job;
  return jsonb_build_object('jobId', v_job, 'status', v_out, 'attempt', j.attempts);
end $$;

-- A failed attempt. Retryable failures wait for the backoff and go again until max_attempts; everything else is dead-lettered.
create or replace function public.distribution_fail(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_job uuid := (p->>'job_id')::uuid; j record; v_retry boolean; v_wait int; v_err text := left(coalesce(p->>'error', 'unknown error'), 1000);
begin
  select * into j from growth_distribution_jobs where id = v_job and worker_kind = 'authority' for update;
  if j.id is null then raise exception 'distribution:not_found' using errcode = 'P0001'; end if;
  if j.status <> 'claimed' or j.claimed_by is distinct from p->>'worker' then raise exception 'distribution:not_claimed' using errcode = 'P0001'; end if;
  v_retry := coalesce((p->>'retryable')::boolean, false) and j.attempts < j.max_attempts;
  insert into growth_distribution_results (job_id, outcome, metrics, error, attempt)
  values (v_job, case when v_retry then 'retry' else 'failed' end, jsonb_build_object('retryable', coalesce((p->>'retryable')::boolean, false)), v_err, j.attempts);
  if v_retry then
    v_wait := distribution_backoff_seconds(j.attempts);
    update growth_distribution_jobs set status = 'retry_wait', next_attempt_at = now() + make_interval(secs => v_wait), last_error = v_err,
           claimed_by = null, lease_until = null, updated_at = now() where id = v_job;
    return jsonb_build_object('jobId', v_job, 'status', 'retry_wait', 'attempt', j.attempts, 'retryInSeconds', v_wait);
  end if;
  update growth_distribution_jobs set status = 'dead_letter', dead_lettered_at = now(), last_error = v_err, claimed_by = null, lease_until = null, updated_at = now() where id = v_job;
  return jsonb_build_object('jobId', v_job, 'status', 'dead_letter', 'attempt', j.attempts);
end $$;

-- Per-recipient guard for fan-out channels. True = this caller may send to this recipient now. False = already reserved/sent/skipped:
-- do not send. A previously FAILED delivery (the provider said no) may be reserved again.
create or replace function public.distribution_reserve_delivery(p_job uuid, p_recipient text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  insert into distribution_deliveries (job_id, recipient_ref, state) values (p_job, p_recipient, 'reserved') on conflict do nothing;
  get diagnostics n = row_count;
  if n = 1 then return true; end if;
  update distribution_deliveries set state = 'reserved', updated_at = now(), reason = null where job_id = p_job and recipient_ref = p_recipient and state = 'failed';
  get diagnostics n = row_count;
  return n = 1;
end $$;

create or replace function public.distribution_mark_delivery(p_job uuid, p_recipient text, p_state text, p_reason text default null, p_external text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_state not in ('sent', 'failed', 'skipped') then raise exception 'distribution:bad_state' using errcode = 'P0001'; end if;
  insert into distribution_deliveries (job_id, recipient_ref, state, reason, external_id) values (p_job, p_recipient, p_state, left(p_reason, 200), p_external)
  on conflict (job_id, recipient_ref) do update set state = excluded.state, reason = excluded.reason, external_id = excluded.external_id, updated_at = now();
end $$;

-- Operator action: put a dead-lettered or indeterminate job back in the queue ONLY after a human has checked what really happened.
create or replace function public.distribution_requeue(p_job uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if p_reason is null or length(trim(p_reason)) < 5 then raise exception 'distribution:reason_required' using errcode = 'P0001'; end if;
  update growth_distribution_jobs set status = 'retry_wait', attempts = 0, next_attempt_at = now(), dead_lettered_at = null, last_error = left('requeued: ' || p_reason, 1000), updated_at = now()
   where id = p_job and worker_kind = 'authority' and status in ('dead_letter', 'indeterminate');
  get diagnostics n = row_count;
  return jsonb_build_object('requeued', n = 1);
end $$;

create or replace function public.distribution_status_report() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(channel || ':' || status, n), '{}'::jsonb)
    from (select channel, status, count(*) n from growth_distribution_jobs where worker_kind = 'authority' group by channel, status) q
$$;

-- The M18 operator verb, re-created with the ON CONFLICT target that matches the widened unique constraint (0072).
-- Behaviour for operator jobs is unchanged (audience_segment defaults to 'all'); ownership stays with growth_owner.
create or replace function public.growth_api_enqueue_distribution_job(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_ver uuid := (growth_need(p, 'content_version_id'))::uuid; v_status text; v_id uuid; v_when timestamptz; v_resp jsonb; v_created boolean := true;
begin
  v_prev := growth_idem_check('enqueue_distribution_job', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  perform growth_need(p, 'channel');
  select status into v_status from growth_content_versions where id = v_ver;
  if v_status is null then raise exception 'growth:not_found' using errcode = 'P0001'; end if;
  if v_status not in ('approved', 'published') then raise exception 'growth:content_not_approved' using errcode = 'P0001'; end if;
  v_when := coalesce((p->>'scheduled_for')::timestamptz, date_trunc('minute', now()));
  insert into growth_distribution_jobs (content_version_id, channel, scheduled_for, payload, decision_id)
  values (v_ver, p->>'channel', v_when, coalesce(p->'payload', '{}'::jsonb), nullif(p->>'decision_id', '')::uuid)
  on conflict (content_version_id, channel, scheduled_for, audience_segment, schedule_slot) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from growth_distribution_jobs where content_version_id = v_ver and channel = p->>'channel' and scheduled_for = v_when and audience_segment = 'all' and schedule_slot = '';
    v_created := false;
  end if;
  v_resp := jsonb_build_object('jobId', v_id, 'created', v_created);
  return growth_idem_store('enqueue_distribution_job', p_key, v_hash, v_resp);
end $$;

revoke all on function public.distribution_idempotency_key(uuid, text, text, text), public.distribution_backoff_seconds(int), public.distribution_enqueue(jsonb),
  public.distribution_claim(text, int, int), public.distribution_complete(jsonb), public.distribution_fail(jsonb), public.distribution_reserve_delivery(uuid, text),
  public.distribution_mark_delivery(uuid, text, text, text, text), public.distribution_requeue(uuid, text), public.distribution_status_report() from public, anon, authenticated;
grant execute on function public.distribution_idempotency_key(uuid, text, text, text), public.distribution_backoff_seconds(int), public.distribution_enqueue(jsonb),
  public.distribution_claim(text, int, int), public.distribution_complete(jsonb), public.distribution_fail(jsonb), public.distribution_reserve_delivery(uuid, text),
  public.distribution_mark_delivery(uuid, text, text, text, text), public.distribution_requeue(uuid, text), public.distribution_status_report() to service_role;
