#!/usr/bin/env bash
# Real multi-session race for the partner outreach send claim (security review PUB-01).
# Needs a database with the migrations applied (run scripts/rehearse-migrations.sh first):
#   REHEARSAL_DB=<db> PGHOST=/tmp PGPORT=5544 PGUSER=postgres tests/sql/security-public-concurrency.sh
# It commits one approved outreach, races SESSIONS parallel psql sessions at partners_claim_send, and asserts that exactly ONE session
# was told it may email (the rest get send_in_flight), that a parallel mark of the sent outreach succeeds exactly once, then deletes its rows.
set -euo pipefail
DB=${REHEARSAL_DB:-rehearsal}
SESSIONS=${SESSIONS:-12}
P="psql -v ON_ERROR_STOP=1 -X -q -t -A -d $DB"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

cleanup() {
  $P <<'SQL' >/dev/null
delete from public.growth_outreach where outreach_key like 'ptr-%' and partner_id in (select id from public.growth_partners where provider_id = 'provider:conc');
delete from public.growth_partners where provider_id = 'provider:conc';
delete from public.provider_contacts where provider_id = 'provider:conc';
delete from public.provider_domains where provider_id = 'provider:conc';
delete from public.opportunity_providers where id = 'provider:conc';
update private.settings set value = 'true'::jsonb where key = 'outreach_requires_dossier';
SQL
}
cleanup
# This race test covers the send claim, not the dossier gate (tests/sql/leads-qualification.sql does); the gate is restored by cleanup.
$P -c "update private.settings set value = 'false'::jsonb where key = 'outreach_requires_dossier'" >/dev/null
$P <<'SQL' >/dev/null
insert into public.opportunity_providers (id, slug, name, website_url) values ('provider:conc', 'conc', 'Conc Foundation', 'https://conc.org');
insert into public.provider_domains (provider_id, domain, verification_state, verification_basis, verified_by, verified_at) values ('provider:conc', 'conc.org', 'verified', 'DNS TXT record and editorial review', 'editor@providia.test', now());
insert into public.provider_contacts (provider_id, purpose, kind, value, obtained_via, source_url, obtained_by) values ('provider:conc', 'partnership', 'email', 'partnerships@conc.org', 'provider_website', 'https://conc.org/contact', 'editor@providia.test');
SQL
OUT=$($P <<'SQL'
select o from (
  select (public.partners_draft_outreach(public.partners_ensure_partner('provider:conc'), (select id from public.provider_contacts where value = 'partnerships@conc.org'),
          'email', 'feed', 'opportunity_feed', 'A free feed', 'Hello. A free feed of verified opportunities.', 'admin@providia.test')) d
) x, lateral (select (d->>'outreachId') || ' ' || (d->>'contentHash') o) y;
SQL
)
OID=${OUT%% *}
HASH=${OUT##* }
$P -c "select public.partners_approve_outreach('$OID', 'admin@providia.test', '$HASH')" >/dev/null

# 1. Race the claim: every session tries to become the one that emails.
for i in $(seq 1 "$SESSIONS"); do
  ( $P -c "select public.partners_claim_send('$OID', 'racer-$i@providia.test')->>'ok'" > "$TMP/claim-$i" ) &
done
wait
WON=$(cat "$TMP"/claim-* | grep -c '^true' || true)
[ "$WON" = "1" ] || { echo "FAIL: $WON sessions were allowed to send (expected exactly 1)"; cleanup; exit 1; }
HELD=$($P -c "select count(*) from public.partner_outreach_send_claims where outreach_id = '$OID' and released_at is null")
[ "$HELD" = "1" ] || { echo "FAIL: $HELD live claims (expected 1)"; cleanup; exit 1; }
echo "ok claim: $SESSIONS racing sessions, exactly one allowed to email"

# 2. Race the mark: the claim holder and many impatient callers all try to record the send; only the first can.
rm -f "$TMP"/mark-*
for i in $(seq 1 "$SESSIONS"); do
  ( if $P -c "select public.partners_mark_dispatched('$OID', 'email', 'msg-$i', 'racer-$i@providia.test')" >/dev/null 2>"$TMP/err-$i"; then echo ok > "$TMP/mark-$i"; else echo refused > "$TMP/mark-$i"; fi ) &
done
wait
MARKED=$(cat "$TMP"/mark-* | grep -c '^ok' || true)
[ "$MARKED" = "1" ] || { echo "FAIL: $MARKED sessions recorded the send (expected exactly 1)"; cleanup; exit 1; }
SENT=$($P -c "select count(*) from public.growth_outreach where id = '$OID' and status = 'sent'")
[ "$SENT" = "1" ] || { echo "FAIL: outreach not sent"; cleanup; exit 1; }
echo "ok mark: $SESSIONS racing marks, exactly one recorded"

# 3. Double-fire an idempotent growth operator verb: the same Idempotency-Key from many sessions at once creates exactly one decision.
idem_cleanup() {
  $P -c "delete from public.growth_decision_evidence where decision_id in (select id from public.growth_decisions where summary = 'conc-idem-test')" >/dev/null 2>&1 || true
  $P -c "delete from public.growth_decisions where summary = 'conc-idem-test'" >/dev/null 2>&1 || true
  $P -c "delete from public.growth_idempotency where idem_key = 'conc-idem-key-0001'" >/dev/null 2>&1 || true
}
idem_cleanup
BODY='{"kind":"no_action","subject_type":"other","summary":"conc-idem-test","rationale":"race","no_evidence_reason":"concurrency test"}'
for i in $(seq 1 "$SESSIONS"); do
  ( $P -c "select public.growth_api_record_decision('conc-idem-key-0001', '$BODY'::jsonb)->>'decisionId'" > "$TMP/idem-$i" 2>"$TMP/idem-err-$i" ) &
done
wait
DECISIONS=$($P -c "select count(*) from public.growth_decisions where summary = 'conc-idem-test'")
DISTINCT_IDS=$(cat "$TMP"/idem-[0-9]* | sort -u | grep -c . || true)
[ "$DECISIONS" = "1" ] || { echo "FAIL: $DECISIONS decisions were created by $SESSIONS identical requests (expected 1)"; idem_cleanup; cleanup; exit 1; }
[ "$DISTINCT_IDS" = "1" ] || { echo "FAIL: callers saw $DISTINCT_IDS different decision ids (expected the same one for all)"; idem_cleanup; cleanup; exit 1; }
echo "ok idempotency: $SESSIONS identical concurrent requests, one decision, one answer"
idem_cleanup
cleanup
echo "ok outreach concurrency"
