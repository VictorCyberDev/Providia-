# M10 — Retention & Change-Driven Lifecycle

Status: **CLOSED — APPROVED RELEASE**

## Frozen parent

M10 started from the production-accepted M9 release:

`ca91f2f695d2868626db41cafc94d2592fa93898`

Implementation branch:

`milestone-10-retention-lifecycle`

Accepted implementation head:

`4726eb9ea56b64b7ec585bd982d695d81b8b605b`

PR #11 merged as:

`762ad77903d0bb99406676d3010b4e5fa774519e`

Exact-head CI #377 passed **340 / 340** Playwright/unit tests together with install, typecheck, lint, production build and production-start validation.

## Purpose

M10 makes Providia useful after the first discovery/application session by bringing a student back for real product-state changes, not generic engagement spam.

The retention loop is:

`Save / Start → Observe change → Explain why it matters → Return to the right surface → Act`

M10 owns intentional return usage driven by opportunity lifecycle and student application state.

## Architecture

### 1. Evidence-backed lifecycle compiler

The lifecycle compiler recognizes semantically separate signals:

- deadline approaching;
- deadline changed;
- applications opened;
- a new/reopened cycle;
- eligibility information changed;
- a material listing change.

Every signal requires stable opportunity identity, evidence identity, explanatory detail and a destination. Signals fail closed when any of those are absent. Only saved or application-tracked opportunities are eligible.

Opening/reopening is deliberately a neutral lifecycle/system notice, not an M7 `match`. M10 cannot redefine matching, eligibility or private priority.

### 2. Live deadline lifecycle

The first production producer is deadline risk because it can be derived truthfully from already-canonical data without inventing historical state.

It uses:

- the live opportunity deadline and deadline verification timestamp;
- `State.saved` and non-terminal applications;
- the student's enabled `Deadline in N days` Routines;
- stable Provider → Programme → Cycle identity when available.

A submitted/decision application suppresses deadline reminders even if starting the application implicitly saved the opportunity.

M3 opening/reopening, eligibility-change and material-change events use the same compiler contract when they are emitted from the trusted change-intelligence layer. M10 does not fake those events by comparing ephemeral browser state.

### 3. One existing notification centre

M10 materializes lifecycle notices into the existing `State.notices`; it does not create a second inbox. Stable lifecycle IDs deduplicate repeat app boots, and a maximum of three new lifecycle notices can be surfaced per boot to prevent bursts.

Lifecycle destinations carry first-party return attribution. Returning through one records `lifecycle_return` and removes the attribution parameter from the visible URL so refreshes do not double-count it.

### 4. Consent and channel boundary

In-app lifecycle notices are the production delivery channel in M10.

Email/device eligibility is explicitly computed from the existing account consent and device preference contract. This release does **not** invent a new outbound transport or bypass the current product statement that Push API delivery is not active. Any later transport must consume the M10 eligibility result.

### 5. Measurement

The existing first-party analytics pipeline records lifecycle notice creation and intentional lifecycle return. M10 does not introduce third-party tracking or use lifecycle engagement to change public ranking, trust, eligibility, readiness or private priority.

## Preserved invariants

- M8 Passport and Funding Command Center semantics remain unchanged.
- M7 eligibility, uncertainty, personalization and private-priority semantics remain unchanged.
- M9 Application OS execution ordering remains unchanged.
- Public M5/M6 discovery ranking, canonicals, indexability and sharing remain unchanged.
- Warning listings remain neutral and are never promoted as priority/best-match items.
- No award/admission/funding probability is introduced.
- No payment/Plus signal affects lifecycle relevance.
- No new browser database privilege or Supabase migration is introduced.
- Existing local/private application state remains the relationship source of truth.
- M11 Funding Newsroom, M12 Scam Intelligence expansion and M13 global growth/CRM remain out of scope.

## Acceptance evidence

1. Branch rooted exactly at the production-accepted M9 SHA `ca91f2f695d2868626db41cafc94d2592fa93898`.
2. Lifecycle signal compilation is deterministic, evidenced and deduplicable.
3. Only saved or application-tracked opportunities can produce lifecycle notices.
4. Deadline, opening/reopening, eligibility and material-change semantics remain distinct.
5. Live deadline notices honor enabled deadline Routines and suppress terminal applications.
6. M10 uses the existing notification centre and caps new lifecycle items per boot.
7. Intentional lifecycle return is first-party measurable without persistent cross-session tracking.
8. Email/device eligibility cannot bypass existing consent/preferences; no unsupported Push transport is claimed.
9. Warning/commercial/payment signals cannot change lifecycle truth or M7–M9 decisions.
10. No M11+ implementation appears in the accepted diff.
11. Exact final head `4726eb9ea56b64b7ec585bd982d695d81b8b605b` passed CI #377 with 340 / 340 tests.
12. PR #11 merged only after CI and review gates were green.

The commit that records this closure is the approved M10 production release trigger. Production readiness, route smoke and runtime-error checks are verified against that exact deployment before M10 is reported externally as closed.
