# M9 — Application OS

Status: **CLOSED**

## Frozen parent

M9 started from the closed M8 production release:

`689320e21c1adadc0b0d58def6ec3cbfe9c81296`

Implementation branch:

`milestone-9-application-os`

## Purpose

M9 turns Providia from a system that tells a student what is ready into a system that safely orchestrates the work required to finish an application.

The product loop is:

`Discover → Decide → Prepare → Review → Submit → Confirm`

M7 remains authoritative for explainable eligibility/private priority. M8 remains authoritative for Application Passport and Funding Command Center readiness. M9 consumes those foundations; it does not redefine them.

## Delivered architecture

M9 adds an Application OS layer to each existing private application workspace.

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

Unknown or missing requirement sets fail closed to the official provider page, and passed deadlines fail closed to provider verification rather than submission encouragement.

## Submission boundary

Provider-side submission remains user-controlled in M9.

Providia may organize, draft, prepare, review and hand off. It does not silently:

- submit an external application;
- fill an external provider form without an explicit provider-side execution contract;
- upload a private file to an external provider;
- contact a referee or institution;
- claim an external portal accepted an application.

The student confirms submission only after the official provider portal shows it as submitted.

## Preserved invariants

- M8 Passport and Funding Command Center semantics remain unchanged.
- M7 eligibility, uncertainty, personalization and private-priority semantics remain unchanged.
- Public M5/M6 discovery ranking, canonicals, indexability and sharing remain unchanged.
- Warning listings remain excluded from private priority.
- No award/admission/funding probability is introduced.
- No payment/Plus signal affects execution ordering.
- No new browser database privilege or Supabase migration is introduced.
- Existing local/private application state remains the source of truth.
- Outcome analytics, competitiveness scoring and later relational projection remain out of scope.

## Acceptance record

- Frozen M8 production parent: `689320e21c1adadc0b0d58def6ec3cbfe9c81296`
- Accepted M9 implementation head: `c58b8bb412a5ab0b57ab7e841b1a046b015b1fbb`
- PR: `#10 — M9: Application OS`
- Merge commit: `740a227f1f75ea5eff856c7992ab08943372dcbe`
- Exact-head pull-request CI run: `38606103934` (run #370)
- Typecheck: **PASS**
- Lint: **PASS** with zero errors; 16 pre-existing warnings remained outside M9 scope
- Production build: **PASS**
- Production-start smoke: **PASS**
- Full Playwright/unit validation: **PASS — 327/327 tests**
- M9 missing-requirement precedence: **PASS**
- M9 unknown-requirement fail-closed behavior: **PASS**
- M9 official-verification and recommendation lead-time ordering: **PASS**
- M9 portal-review/final-review sequencing: **PASS**
- M9 submitted-state no-resubmit/no-fabricated-gate semantics: **PASS**
- M9 expired-deadline fail-closed behavior: **PASS**
- M8 Passport/Funding Command Center regressions: **PASS on mobile and desktop**
- M7 eligibility/personalization/private-priority regressions: **PASS**
- M5/M6 search/discovery regressions: **PASS on mobile and desktop**
- Application detail accessibility regression: **PASS on mobile and desktop**
- PR review threads: **none unresolved before merge**

During M9 review, one material issue was caught before acceptance: an unknown/empty requirement set could have looked complete. The accepted head adds an explicit `requirementsKnown` gate so that state fails closed to the official provider instead. Submitted applications also preserve the truth of review-gate history rather than fabricating completed gates after the fact.

## Production release

This closure commit is the approved M9 production release trigger. M9 is considered production-accepted only when Vercel reports this exact closure commit READY and live Application OS smoke checks pass.

Any production-only defect must reopen M9 or be handled as a bounded M9 closure hotfix. M10 must start only from the accepted M9 production release.
