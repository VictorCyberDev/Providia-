-- Distribution queue (0072, 0073): idempotency, claim ownership, bounded retry with backoff, dead letter, indeterminate leases,
-- per-recipient reservation, and compatibility of the M18 operator enqueue verb. Rolls back everything it creates.
-- True multi-session concurrency is exercised by tests/sql/authority-concurrency.sh (it needs separate connections).
\set ON_ERROR_STOP on
begin;

do $$
declare
  asset uuid; ver uuid; draft_ver uuid; r jsonb; r2 jsonb; j1 uuid; j2 uuid; j3 uuid; msg text; claimed jsonb; n int; secs int;
begin
  -- fixtures: one published version (via the authority writer) and one draft version
  r := public.authority_persist_asset(jsonb_build_object(
    'slug', 'dist-test', 'kind', 'newsroom_item', 'title', 't', 'body', 'b', 'content_hash', repeat('c', 64),
    'blocks', '[{"id":"b","type":"deadline_table"}]'::jsonb, 'claims', '[{"id":"c","text":"t","traces":["fact:z"]}]'::jsonb,
    'fact_refs', '[{"ref":"fact:z","kind":"opportunity_fact","fingerprint":"0123456789abcdef"}]'::jsonb,
    'sources', '[{"source_type":"opportunity_cycle","ref":"z"}]'::jsonb));
  asset := (r->>'assetId')::uuid; ver := (r->>'versionId')::uuid;
  insert into growth_content_versions (asset_id, version, status, title, body) values (asset, 99, 'draft', 't', 'b') returning id into draft_ver;

  -- ── key vector shared with the TypeScript twin ──
  assert public.distribution_idempotency_key('00000000-0000-0000-0000-000000000001', 'email', 'digest_subscribers', '2026-10-25') = '0f253bd72bb3ca61b8a0ba8a26dd328020ef2da2c6de890b12c98d473c4be6ab', 'key vector';
  -- ── backoff: 60s doubling, capped at 6 hours ──
  assert public.distribution_backoff_seconds(1) = 60 and public.distribution_backoff_seconds(2) = 120 and public.distribution_backoff_seconds(3) = 240, 'backoff doubles';
  assert public.distribution_backoff_seconds(9) = 15360 and public.distribution_backoff_seconds(10) = 21600 and public.distribution_backoff_seconds(40) = 21600, 'backoff is capped';

  -- ── enqueue: only approved/published content; idempotent per (version, channel, segment, slot) ──
  begin perform public.distribution_enqueue(jsonb_build_object('content_version_id', draft_ver, 'channel', 'email', 'schedule_slot', 's1')); assert false, 'draft version enqueued';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'distribution:content_not_approved', msg; end;
  begin perform public.distribution_enqueue(jsonb_build_object('content_version_id', ver, 'channel', 'carrier-pigeon', 'schedule_slot', 's1')); assert false, 'bad channel';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'distribution:bad_channel', msg; end;
  begin perform public.distribution_enqueue(jsonb_build_object('content_version_id', ver, 'channel', 'email')); assert false, 'missing slot';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'distribution:missing_field', msg; end;

  r := public.distribution_enqueue(jsonb_build_object('content_version_id', ver, 'channel', 'email', 'audience_segment', 'digest_subscribers', 'schedule_slot', '2026-10-25', 'payload', '{"subject":"x"}'::jsonb));
  j1 := (r->>'jobId')::uuid;
  assert (r->>'created')::boolean, 'first enqueue creates';
  r2 := public.distribution_enqueue(jsonb_build_object('content_version_id', ver, 'channel', 'email', 'audience_segment', 'digest_subscribers', 'schedule_slot', '2026-10-25', 'payload', '{"subject":"different payload, same key"}'::jsonb));
  assert not (r2->>'created')::boolean and (r2->>'jobId')::uuid = j1, 'the same (version, channel, segment, slot) is the same job';
  r2 := public.distribution_enqueue(jsonb_build_object('content_version_id', ver, 'channel', 'email', 'audience_segment', 'other_segment', 'schedule_slot', '2026-10-25'));
  assert (r2->>'created')::boolean, 'another segment is another job even at the same slot';
  r2 := public.distribution_enqueue(jsonb_build_object('content_version_id', ver, 'channel', 'email', 'audience_segment', 'digest_subscribers', 'schedule_slot', '2026-11-01'));
  assert (r2->>'created')::boolean, 'another slot is another job';
  assert (select count(*) from growth_distribution_jobs where content_version_id = ver) = 3, 'three distinct jobs';
  assert (select status from growth_distribution_jobs where id = j1) = 'scheduled', 'authority jobs start scheduled, not queued (so M18 operator verbs never see them)';
  assert (select count(*) from jsonb_array_elements(public.growth_api_next_distribution_jobs('{}'))) = 0, 'operator listing does not see authority jobs';

  -- ── claim: ownership, no double claim, future jobs not claimable ──
  update growth_distribution_jobs set scheduled_for = now() - interval '1 minute' where content_version_id = ver and schedule_slot = '2026-10-25';
  update growth_distribution_jobs set scheduled_for = now() + interval '1 day' where content_version_id = ver and schedule_slot = '2026-11-01';
  claimed := public.distribution_claim('worker-a', 10, 300);
  assert jsonb_array_length(claimed) = 2, 'two due jobs claimed: ' || claimed::text;
  assert jsonb_array_length(public.distribution_claim('worker-b', 10, 300)) = 0, 'a second worker gets nothing: the jobs are claimed and the third is in the future';
  assert (select attempts from growth_distribution_jobs where id = j1) = 1, 'a claim is an attempt';

  -- ── completion: only the owner; one result per attempt; sent vs exported honesty ──
  begin perform public.distribution_complete(jsonb_build_object('job_id', j1, 'worker', 'worker-b', 'outcome', 'sent')); assert false, 'a non-owner completed the job';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'distribution:not_claimed', msg; end;
  begin perform public.distribution_complete(jsonb_build_object('job_id', j1, 'worker', 'worker-a', 'outcome', 'delivered')); assert false, 'unknown outcome accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'distribution:bad_outcome', msg; end;
  r := public.distribution_complete(jsonb_build_object('job_id', j1, 'worker', 'worker-a', 'outcome', 'sent', 'external_id', 'msg-1'));
  assert r->>'status' = 'sent', r::text;
  assert (select status || '/' || publication_state || '/' || external_id from growth_distribution_jobs where id = j1) = 'sent/published/msg-1', 'sent job state';
  begin perform public.distribution_complete(jsonb_build_object('job_id', j1, 'worker', 'worker-a', 'outcome', 'sent')); assert false, 'a completed job was completed twice';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'distribution:not_claimed', msg; end;
  assert (select count(*) from growth_distribution_results where job_id = j1 and outcome = 'sent') = 1, 'exactly one sent record';
  begin insert into growth_distribution_results (job_id, outcome, attempt) values (j1, 'sent', 1); assert false, 'a second record for the same attempt accepted';
  exception when unique_violation then null; end;

  select id into j2 from growth_distribution_jobs where content_version_id = ver and audience_segment = 'other_segment';
  r := public.distribution_complete(jsonb_build_object('job_id', j2, 'worker', 'worker-a', 'outcome', 'exported', 'metrics', '{"note":"adapter not connected: needs WhatsApp credentials"}'::jsonb));
  assert (select status || '/' || publication_state from growth_distribution_jobs where id = j2) = 'exported/exported', 'an exported job is not "sent" and not "published"';
  assert (select external_id from growth_distribution_jobs where id = j2) is null, 'no external id is invented for an export';

  -- ── retry with backoff, then dead letter at max_attempts ──
  r := public.distribution_enqueue(jsonb_build_object('content_version_id', ver, 'channel', 'telegram', 'schedule_slot', 'retry-test', 'max_attempts', 3));
  j3 := (r->>'jobId')::uuid;
  update growth_distribution_jobs set scheduled_for = now() - interval '1 minute' where id = j3;
  claimed := public.distribution_claim('worker-a', 10, 300);
  assert claimed->0->>'id' = j3::text and (claimed->0->>'attempt')::int = 1, 'attempt 1';
  r := public.distribution_fail(jsonb_build_object('job_id', j3, 'worker', 'worker-a', 'error', 'timeout', 'retryable', true));
  assert r->>'status' = 'retry_wait' and (r->>'retryInSeconds')::int = 60, 'first retry waits 60s: ' || r::text;
  assert jsonb_array_length(public.distribution_claim('worker-a', 10, 300)) = 0, 'a job in backoff is not claimable yet';
  update growth_distribution_jobs set next_attempt_at = now() - interval '1 second' where id = j3;
  claimed := public.distribution_claim('worker-b', 10, 300);
  assert claimed->0->>'id' = j3::text and (claimed->0->>'attempt')::int = 2, 'attempt 2 after the backoff';
  r := public.distribution_fail(jsonb_build_object('job_id', j3, 'worker', 'worker-b', 'error', 'timeout', 'retryable', true));
  assert r->>'status' = 'retry_wait' and (r->>'retryInSeconds')::int = 120, 'second retry waits 120s';
  update growth_distribution_jobs set next_attempt_at = now() - interval '1 second' where id = j3;
  claimed := public.distribution_claim('worker-b', 10, 300);
  assert (claimed->0->>'attempt')::int = 3, 'attempt 3';
  r := public.distribution_fail(jsonb_build_object('job_id', j3, 'worker', 'worker-b', 'error', 'timeout', 'retryable', true));
  assert r->>'status' = 'dead_letter', 'retries are bounded: dead letter at max_attempts ' || r::text;
  assert (select dead_lettered_at is not null and last_error = 'timeout' from growth_distribution_jobs where id = j3), 'dead letter records time and reason';
  update growth_distribution_jobs set next_attempt_at = null where id = j3;
  assert jsonb_array_length(public.distribution_claim('worker-b', 10, 300)) = 0, 'dead letters are never claimed';
  assert (select count(*) from growth_distribution_results where job_id = j3 and outcome = 'retry') = 2 and (select count(*) from growth_distribution_results where job_id = j3 and outcome = 'failed') = 1, 'every attempt is recorded';

  -- a permanent failure dead-letters on the first attempt
  r := public.distribution_enqueue(jsonb_build_object('content_version_id', ver, 'channel', 'social', 'schedule_slot', 'permanent'));
  update growth_distribution_jobs set scheduled_for = now() - interval '1 minute' where id = (r->>'jobId')::uuid;
  claimed := public.distribution_claim('worker-a', 10, 300);
  r := public.distribution_fail(jsonb_build_object('job_id', (claimed->0->>'id')::uuid, 'worker', 'worker-a', 'error', 'payload rejected', 'retryable', false));
  assert r->>'status' = 'dead_letter' and (r->>'attempt')::int = 1, 'permanent failure is dead-lettered immediately';

  -- requeue needs a human reason and only works on dead letters / indeterminate jobs
  begin perform public.distribution_requeue(j3, 'x'); assert false, 'requeue without a reason';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'distribution:reason_required', msg; end;
  assert (public.distribution_requeue(j1, 'checked the provider dashboard by hand')->>'requeued')::boolean = false, 'a sent job cannot be requeued';
  assert (public.distribution_requeue(j3, 'provider outage resolved, checked by hand')->>'requeued')::boolean, 'a dead letter can be requeued by a human';

  update growth_distribution_jobs set status = 'cancelled', next_attempt_at = null where id = j3;  -- park the requeued job so the lease test is isolated
  -- ── a worker that dies mid-send: the lease expires into indeterminate and is NOT retried ──
  r := public.distribution_enqueue(jsonb_build_object('content_version_id', ver, 'channel', 'email', 'schedule_slot', 'lease-test'));
  update growth_distribution_jobs set scheduled_for = now() - interval '1 minute' where id = (r->>'jobId')::uuid;
  claimed := public.distribution_claim('worker-dead', 1, 30);
  assert jsonb_array_length(claimed) = 1, 'claimed by the worker that will die';
  update growth_distribution_jobs set lease_until = now() - interval '1 second' where id = (r->>'jobId')::uuid;
  claimed := public.distribution_claim('worker-b', 10, 300);
  assert not exists (select 1 from jsonb_array_elements(claimed) c where c->>'id' = r->>'jobId'), 'an expired lease is not handed to another worker';
  assert (select status from growth_distribution_jobs where id = (r->>'jobId')::uuid) = 'indeterminate', 'expired lease becomes indeterminate';
  begin perform public.distribution_complete(jsonb_build_object('job_id', (r->>'jobId')::uuid, 'worker', 'worker-dead', 'outcome', 'sent')); assert false, 'a zombie worker completed an indeterminate job';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'distribution:not_claimed', msg; end;

  -- ── per-recipient reservation ──
  assert public.distribution_reserve_delivery(j1, 'user-1') = true, 'first reservation';
  assert public.distribution_reserve_delivery(j1, 'user-1') = false, 'a second reservation for the same recipient is refused';
  perform public.distribution_mark_delivery(j1, 'user-1', 'sent', null, 'm1');
  assert public.distribution_reserve_delivery(j1, 'user-1') = false, 'a sent recipient is never reserved again';
  assert public.distribution_reserve_delivery(j1, 'user-2') = true, 'another recipient is independent';
  perform public.distribution_mark_delivery(j1, 'user-2', 'failed', 'provider said no');
  assert public.distribution_reserve_delivery(j1, 'user-2') = true, 'a delivery the provider refused may be reserved again';
  perform public.distribution_mark_delivery(j1, 'user-3', 'skipped', 'opted out');
  assert public.distribution_reserve_delivery(j1, 'user-3') = false, 'an opted-out recipient stays skipped';
  begin perform public.distribution_mark_delivery(j1, 'user-4', 'delivered'); assert false, 'bad delivery state';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'distribution:bad_state', msg; end;

  -- ── the M18 operator verb still works, with its widened unique key ──
  r := public.growth_api_enqueue_distribution_job('operator-key-0001', jsonb_build_object('content_version_id', ver, 'channel', 'partner', 'scheduled_for', '2026-12-01T09:00:00Z'));
  assert (r->>'created')::boolean, 'operator enqueue still creates';
  r2 := public.growth_api_enqueue_distribution_job('operator-key-0002', jsonb_build_object('content_version_id', ver, 'channel', 'partner', 'scheduled_for', '2026-12-01T09:00:00Z'));
  assert not (r2->>'created')::boolean and r2->>'jobId' = r->>'jobId', 'operator enqueue is still idempotent per (version, channel, time)';
  assert (select worker_kind from growth_distribution_jobs where id = (r->>'jobId')::uuid) = 'operator', 'operator jobs stay operator jobs';
  claimed := public.distribution_claim('worker-a', 100, 300);
  assert not exists (select 1 from jsonb_array_elements(claimed) c where c->>'id' = r->>'jobId'), 'claim ignores operator jobs';
  assert (select status from growth_distribution_jobs where id = (r->>'jobId')::uuid) = 'queued', 'the distribution worker never touches operator jobs';

  -- ── constraints ──
  begin update growth_distribution_jobs set status = 'claimed', claimed_by = null where id = j2; assert false, 'claimed without owner/lease';
  exception when check_violation then null; end;
  begin insert into growth_distribution_jobs (content_version_id, channel, worker_kind, schedule_slot) values (ver, 'web', 'authority', 'nokey'); assert false, 'authority job without idempotency key';
  exception when check_violation then null; end;
  assert (public.distribution_status_report() ? 'email:sent'), 'status report counts by channel and status';
end $$;

rollback;
