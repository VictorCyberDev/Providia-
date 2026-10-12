# Milestone 4 — Control Room & Operating Intelligence Foundation

Status: CLOSED

## Scope

Milestone 4 establishes Providia's protected internal Control Room and operating-intelligence foundation. It consolidates canonical opportunity inventory, M3 trust/provenance state, material-change queues, collector state freshness and runtime reliability into one admin-only, read-only operating surface.

M5 is not part of this milestone and was not started.

## Accepted implementation

- Accepted M4 implementation head: `08f79eadfd35546dc3c18191477fc3aeaaac4d24`
- M4 merge commit: `114dd245baabe18e21077bd500395847c11fdb17`
- Base / prior production release: `7c0a256ff44cfb6c51abe5af081cdd83388e8ac7`
- PR: #4 — M4: Control Room & operating intelligence foundation

## Delivered

- protected `/admin/control-room` integrated with the existing Providia admin shell;
- privileged read-only `/api/admin/control-room` endpoint using the existing `adminOnly()` authorization guard;
- M2 Provider → Programme → Cycle canonical inventory metrics;
- M3 editorial state, strict verification, provenance coverage, source health and evidence inventory;
- unresolved material / critical change queue derived from append-only change and review ledgers;
- collector state-change freshness, explicitly not represented as a successful-run heartbeat;
- M1/runtime-error operating signals;
- deterministic Healthy / Attention / Critical operating posture;
- fail-closed behavior for partial database/read-model failures;
- paginated trust/change read models with explicit safety caps rather than silent row truncation;
- canonical cycle ↔ editorial projection parity enforcement;
- explicit offline behavior that never invents live values;
- Playwright coverage for offline and mocked-live operating posture;
- Control Room coverage in the existing serious/critical axe accessibility gate.

## Security and compatibility

M4 adds no database migration and no public browser database privileges. It introduces no direct M3 mutation path and does not change verification, evidence, source or change-history ownership. Existing `ADMIN_EMAILS`, proxy authorization and `adminOnly()` controls are reused.

No public canonical, sitemap/robots, matching/eligibility, Plus/Paystack, user-state or Vault behavior is changed by M4.

## Live acceptance snapshot

Read-only production validation at M4 acceptance observed:

- Providers: 64
- Programmes: 64
- Cycles: 64
- M3 editorial projections: 64
- Strict verified cycles: 0
- Provenance sources: 0
- Source snapshots: 0
- Fact evidence rows: 0
- Change events: 0
- Change reviews: 0
- Runtime errors in the preceding 24 hours: 0

The Control Room therefore correctly reports an Attention posture while provenance has not yet begun instead of presenting a false Healthy state.

## Acceptance gates

Exact-head CI on `08f79eadfd35546dc3c18191477fc3aeaaac4d24` passed:

- dependency installation;
- TypeScript typecheck;
- lint;
- Next.js production build;
- production server start;
- Playwright validation;
- M4 operating-posture browser tests;
- serious/critical accessibility validation.

Independent adversarial review and live Supabase read-model validation also passed before merge.
