#!/usr/bin/env bash
# Real multi-session concurrency check for distribution_claim (FOR UPDATE SKIP LOCKED) and distribution_reserve_delivery.
# Needs a database that already has the migrations applied (run scripts/rehearse-migrations.sh first):
#   REHEARSAL_DB=<db> PGHOST=/tmp PGPORT=5544 PGUSER=postgres tests/sql/authority-concurrency.sh
# It commits fixture rows, races WORKERS parallel psql sessions at the queue, asserts that every job was claimed by exactly one
# worker exactly once and that a recipient could be reserved by exactly one of many racing sessions, then deletes its rows.
set -euo pipefail
DB=${REHEARSAL_DB:-rehearsal}
JOBS=${JOBS:-60}
WORKERS=${WORKERS:-8}
P="psql -v ON_ERROR_STOP=1 -X -q -t -A -d $DB"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

cleanup() {
  $P <<'SQL' >/dev/null
delete from public.distribution_deliveries where job_id in (select id from public.growth_distribution_jobs where schedule_slot like 'conc-%');
delete from public.growth_distribution_results where job_id in (select id from public.growth_distribution_jobs where schedule_slot like 'conc-%');
delete from public.growth_distribution_jobs where schedule_slot like 'conc-%';
delete from public.authority_fact_refs where version_id in (select v.id from public.growth_content_versions v join public.growth_content_assets a on a.id = v.asset_id where a.slug = 'conc-test');
delete from public.growth_content_sources where version_id in (select v.id from public.growth_content_versions v join public.growth_content_assets a on a.id = v.asset_id where a.slug = 'conc-test');
delete from public.growth_content_versions where asset_id in (select id from public.growth_content_assets where slug = 'conc-test');
delete from public.growth_content_assets where slug = 'conc-test';
SQL
}
cleanup
VER=$($P <<'SQL'
select (public.authority_persist_asset(jsonb_build_object(
  'slug', 'conc-test', 'kind', 'newsroom_item', 'title', 't', 'body', 'b', 'content_hash', repeat('d', 64),
  'blocks', '[{"id":"b","type":"deadline_table"}]'::jsonb, 'claims', '[{"id":"c","text":"t","traces":["fact:conc"]}]'::jsonb,
  'fact_refs', '[{"ref":"fact:conc","kind":"opportunity_fact","fingerprint":"0123456789abcdef"}]'::jsonb,
  'sources', '[{"source_type":"opportunity_cycle","ref":"conc"}]'::jsonb)))->>'versionId';
SQL
)
$P -c "insert into public.growth_distribution_jobs (content_version_id, channel, status, scheduled_for, worker_kind, audience_segment, schedule_slot, idempotency_key)
       select '$VER', 'email', 'scheduled', now() - interval '1 minute', 'authority', 'all', 'conc-' || g, public.distribution_idempotency_key('$VER', 'email', 'all', 'conc-' || g)
       from generate_series(1, $JOBS) g"

# 1. Race the claim.
for w in $(seq 1 "$WORKERS"); do
  (
    while :; do
      out=$($P -c "select c->>'id' from jsonb_array_elements(public.distribution_claim('worker-$w', 3, 300)) c")
      [ -z "$out" ] && break
      echo "$out" >> "$TMP/claimed-$w"
    done
  ) &
done
wait
cat "$TMP"/claimed-* > "$TMP/all" 2>/dev/null || : > "$TMP/all"
TOTAL=$(wc -l < "$TMP/all" | tr -d ' ')
UNIQUE=$(sort -u "$TMP/all" | wc -l | tr -d ' ')
[ "$TOTAL" = "$JOBS" ] || { echo "FAIL: $TOTAL claims for $JOBS jobs"; cleanup; exit 1; }
[ "$UNIQUE" = "$JOBS" ] || { echo "FAIL: a job was claimed twice ($UNIQUE unique of $TOTAL)"; cleanup; exit 1; }
BAD=$($P -c "select count(*) from public.growth_distribution_jobs where schedule_slot like 'conc-%' and (attempts <> 1 or status <> 'claimed')")
[ "$BAD" = "0" ] || { echo "FAIL: $BAD jobs with attempts<>1"; cleanup; exit 1; }
echo "ok claim: $JOBS jobs, $WORKERS workers, each job claimed exactly once"

# 2. Race the per-recipient reservation: many sessions, one recipient, exactly one winner.
JOB=$($P -c "select id from public.growth_distribution_jobs where schedule_slot = 'conc-1'")
for w in $(seq 1 "$WORKERS"); do
  ( $P -c "select public.distribution_reserve_delivery('$JOB', 'racing-recipient')" > "$TMP/res-$w" ) &
done
wait
WINNERS=$(cat "$TMP"/res-* | grep -c '^t$' || true)
[ "$WINNERS" = "1" ] || { echo "FAIL: $WINNERS sessions reserved the same recipient"; cleanup; exit 1; }
echo "ok reserve: $WORKERS racing sessions, exactly one reserved the recipient"

# 3. Race enqueue with the same key: exactly one job.
for w in $(seq 1 "$WORKERS"); do
  ( $P -c "select (public.distribution_enqueue(jsonb_build_object('content_version_id', '$VER', 'channel', 'social', 'schedule_slot', 'conc-same')))->>'created'" > "$TMP/enq-$w" ) &
done
wait
CREATED=$(cat "$TMP"/enq-* | grep -c '^true$' || true)
COUNT=$($P -c "select count(*) from public.growth_distribution_jobs where schedule_slot = 'conc-same'")
[ "$CREATED" = "1" ] && [ "$COUNT" = "1" ] || { echo "FAIL: enqueue race created=$CREATED rows=$COUNT"; cleanup; exit 1; }
echo "ok enqueue: $WORKERS racing enqueues of the same key made exactly one job"
cleanup
echo "CONCURRENCY OK"
