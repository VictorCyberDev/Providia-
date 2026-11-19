# Session handoff

Branch: `providia-3/m00-truth-and-critical-fixes-20261118`  
PR: #34 (draft; mergeable; not deployed)

## Implemented

- Fixed the double-multiplied readiness defect and bounded visible/ARIA progress.
- Added the distinct private `/app/application-passport` route while preserving Opportunity Passport.
- Reconciled navigation, onboarding, Learn reader, accessibility, discovery schema, and partner migration contracts.
- Added the Learn fixture to CI.
- Reconciled PR #30–#34 truth: #33 is merged; #30/#31/#32 are stale/non-mergeable review sources.
- Selectively integrated PR #32's official-page structured metadata recovery with four unit tests; arbitrary scripts and malformed JSON-LD remain excluded.
- Maintained all required `docs/providia-3/` control records.

## Validation evidence

- Production baseline: 57 failures.
- PR #34 progression: 20 failures → 7 failures → 2 migration-harness false negatives.
- The final two assertions were corrected to validate actual PostgreSQL ACL and safe explicit search-path semantics.
- Current exact-head CI must be read before any merge or release. Do not reuse an older run as acceptance evidence.

## Immediate next actions

1. Require exact-head CI success.
2. If red, download the Playwright artifact and repair only evidence-backed failures.
3. Complete authenticated/data/payment/MCP commissioning with authorized credentials and real clients.
4. Keep PR #30/#31 migrations isolated until reconciled against current migration history.
5. Do not deploy or merge merely because repository CI is green; M00 production acceptance and M08–M15 commercial/external evidence remain separate gates.

## Truth boundary

The M00 engineering baseline is materially improved but the full M00–M15 company programme is not complete. Paid-pilot purchases, customer interviews, retention cohorts, institutional agreements, real MCP-client interoperability, webmaster ownership, and production releases require genuine external execution and must never be fabricated.
