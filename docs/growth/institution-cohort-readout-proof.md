# Manual institution readout checkpoint (isolated draft)

Never send participant records, paths, contact details, row identifiers, or exact counts to an institutional partner. Use one fixed 28-day UTC, whole-cohort release only at least one UTC day after the window closes, leaving time for the same-session measurement grace and reconciliation. Compare one consented session to one persisted explicit first save; do not infer it from a registration or paid invoice. Keep any raw counts private. Never substitute pilot seat count, learner list or guesses. Avoid overlap with any earlier share, including dashboards, slide decks or direct messages. Suppress completely when either cell has fewer than five sessions or when the provenance or earlier release ledger is unconfirmed. Do not publish repeated or segmented results.

The helper is pure and only returns eligibility for private review; it cannot query analytics, attest to consent, contact an institution, ensure an exclusive send, or publish a report. A designated human must verify the provenance flags against permitted aggregate data and reserve the single release in the private ledger before a separately approved send. Existing pilot intake defaults and payment definitions are unchanged.

Run: `node --test scripts/qa/institution-cohort-readout.test.mjs` (synthetic only).
