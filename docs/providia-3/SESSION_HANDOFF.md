# Session handoff

Branch: `providia-3/m00-truth-and-critical-fixes-20261118`  
PR: #34 (draft; mergeable after bridge-contract reconciliation; not deployed)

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

## Verified continuation checkpoint — 19 Nov 2026

- Production default branch is `claude/modest-pascal-y5o1bu`; production Vercel READY `dpl_FmEMXFHCigUEtfh9gEc8YFeVyZTf`, SHA `045aab241b21feb3f1ec5d6e43f6a6f78594ed7d` (incorporates PR #36 and PR #37).
- Current M00 branch predecessor commit before this documentation update: `c9858734a4aa9a800726482d55e90dc260c36364`. **Always fetch latest branch head rather than reusing this predecessor.**
- New committed changes: `7fff8a1` SQL safety tests; `997f6d8` hydration-safe currency selection; `7fb4413` mobile currency test; runtime catalogue through funding command, application OS, application detail and statement; unit regression `tests/unit/workspace-runtime-resolution.spec.ts`; unknown provider URL suppression; `c985873` conflict reconciliation in Learn bridge-contract test.
- GitHub PR #34 was initially `dirty` against new production commits but changed to `mergeable=true` after `c985873`; do not merge without exact-head CI and product/security validation.
- Action run `44527110644` (older head) had 2984 passed, two migration contract failures and one flaky mobile currency switch. New branch push runs, including `44593958837`, report failure with no executable steps or downloadable logs. Classify these new runs as **CI infrastructure/execution unverified**, not a passing test nor a proven product regression. Inspect GitHub Actions job startup/billing/runners before repeating full CI.
- Supabase: 137 applied migrations; 260 auth users; 117 live collector rows; one successful NGN ₦5,500 payment record; 16 learning enrollments but zero course completions; 37 paused growth runs.
- Remaining blockers: authentic browser E2E with user authorization, production Learn persistence, paid Paths commerce, real gateway/refund reconciliation, source freshness, verified Search Console access, MCP real-client interoperability, completed customer interviews and institutional contracts. Keep all M00 changes staged. Next actions: diagnose no-step GitHub Actions runner, run exact-head typecheck/lint/build/unit+browser, verify stateful saved-application journey with a real runtime-only opportunity, then re-evaluate release gates. Do not claim M00 accepted or M01–M15 completed.
