# M9 — Application OS

Status: **IN PROGRESS**

## Frozen parent

M9 starts from the closed M8 production release:

`689320e21c1adadc0b0d58def6ec3cbfe9c81296`

Implementation branch:

`milestone-9-application-os`

## Purpose

M9 turns Providia from a system that tells a student what is ready into a system that safely orchestrates the work required to finish an application.

The product loop is:

`Discover → Decide → Prepare → Review → Submit → Confirm`

M7 remains authoritative for explainable eligibility/private priority. M8 remains authoritative for Application Passport and Funding Command Center readiness. M9 consumes those foundations; it does not redefine them.

## First vertical slice — deterministic execution plan

The first M9 slice adds an Application OS layer to each existing private application workspace.

It derives, without a second application store:

- the current execution stage;
- how many execution gates are complete;
- the single next best application action;
- unresolved requirement blockers;
- an explicit official-portal review gate;
- an explicit final-review gate;
- the transition to user-controlled submission and post-submission confirmation.

Requirement completion continues to come from the canonical readiness model. M9 does not invent a second readiness percentage.

The established statement, recommendation-letter, CV, Vault and official-portal flows remain the execution tools. M9 orchestrates them instead of replacing them.

## Submission boundary

This first slice deliberately keeps provider-side submission user-controlled.

Providia may organize, draft, prepare, review and hand off. It must not silently:

- submit an external application;
- fill an external provider form without an explicit future provider-side execution contract;
- upload a private file to an external provider;
- contact a referee or institution;
- claim an external portal accepted an application.

The student confirms submission only after the official provider portal shows it as submitted.

This is a sequencing rule, not a permanent ban on later M9 automation: provider-side automation can only be added after the internal execution contract is deterministic, consented, auditable and covered by acceptance tests.

## Preserved invariants

- M8 Passport and Funding Command Center semantics remain unchanged.
- M7 eligibility, uncertainty, personalization and private-priority semantics remain unchanged.
- Public M5/M6 discovery ranking, canonicals, indexability and sharing remain unchanged.
- Warning listings remain excluded from private priority.
- No award/admission/funding probability is introduced.
- No payment/Plus signal may affect execution ordering.
- No new browser database privilege or Supabase migration is introduced by this slice.
- Existing local/private application state remains the source of truth.
- Outcome analytics, competitiveness scoring and later relational projection remain out of scope.

## Acceptance gates for this slice

1. M9 branch is rooted exactly at the closed M8 production SHA.
2. Application OS derives its stage and next action deterministically from canonical requirement readiness plus explicit review gates.
3. A missing requirement always takes precedence over portal/final review.
4. Recommendation work is prioritized ahead of ordinary missing items because it has external lead time; statement and Vault work reuse their existing tools.
5. Ready applications require explicit official-portal review and final review before the UI presents submission as the next action.
6. Submitted/decision applications are never told to submit again.
7. Closed deadlines are fail-closed into official-page verification rather than submission encouragement.
8. Existing ApplicationDetail remains available and unchanged beneath the orchestration layer.
9. No public ranking, database, payment or M10+ implementation appears in the diff.
10. Typecheck, lint, production build and full Playwright/unit validation must pass before M9 can close.

## Closure

M9 is **not closed** by this first slice. Later bounded slices may deepen execution only after this orchestration contract is green and reviewed.
