# M8 — Application Passport + Funding Command Center

Status: **CLOSED**

## Frozen parent

M8 started from the closed M7 production release:

`1c168ae2d5bed9dbc9adef87b67771c6942db468`

Implementation branch:

`milestone-8-application-passport-command-center`

## Purpose

M8 converts Providia's existing private profile, Vault, application-readiness and M7 intelligence primitives into two bounded student surfaces:

1. **Application Passport** — what reusable application evidence do I already have, what is missing, and what old evidence should I review?
2. **Funding Command Center** — among opportunities I have privately saved or started, what needs attention first and how ready is the application evidence?

M8 is an organization/readiness milestone. It does not execute applications.

## Delivered architecture

### Application Passport

The Passport is a deterministic private read model over the existing local profile, Vault and CV state. It does not create a second file store or copy documents into a new persistence model.

Evidence states are intentionally narrow:

- **Ready** — the fact/file is present in the existing private state;
- **Missing** — the fact/file is not present;
- **Review** — a Vault file was added more than one year ago and should be checked for currency.

`Review` is only an age reminder. It is not a claim that a document expired, is invalid, or will be rejected. `Ready` is also not a verification or acceptance claim.

### Funding Command Center

The existing private `/app/applications` surface is now the Funding Command Center and combines:

- privately saved opportunities;
- started/submitted application state;
- M7 evidence-aware eligibility;
- M7 private priority;
- deadline risk;
- canonical application readiness from requirements, Vault, letters and CV.

The Command Center preserves the M7 personalization boundary. When personalisation is off, M7 continues to receive only the profile fields permitted by that contract.

Warning listings may remain visible if the student saved/started them, but they bypass M7 matching/priority scoring and are shown as not prioritized.

Public discovery/search ordering is unchanged.

The established application-tool entry points remain available from the Command Center: Recommendation letters, CV builder and Interview practice.

## Explicit non-goals / M9 boundary

M8 does **not**:

- submit an application or fill an external form;
- generate or autonomously revise application essays;
- contact referees or institutions;
- upload files to an external application portal;
- predict award/admission/funding probability;
- turn readiness into a chance-of-winning score;
- change public M5/M6 search ranking;
- change M3 editorial/provenance authority;
- change payment or Plus entitlement rules;
- create a second Vault/document persistence system.

M9 Application OS is **NOT STARTED**.

## Acceptance gates

M8 can close only when all of the following are evidenced on the exact accepted head:

1. Typecheck passes.
2. Lint passes with zero new errors.
3. Production build passes.
4. Full Playwright/unit validation passes.
5. M7 evidence-aware eligibility, uncertainty, commercial-neutrality and private-priority regressions remain green.
6. Passport derives only from existing private profile/Vault/CV state and distinguishes present, missing and age-review evidence without validation claims.
7. Command Center composes private saved/application state with M7 priority, deadline risk and canonical readiness without mutating public ranking.
8. Warning listings are never prioritized.
9. Mobile and desktop M8 interaction acceptance passes.
10. M5/M6 canonical/indexability/share regressions remain green.
11. Scope diff contains no M9 application-execution implementation.
12. After merge, the exact approved release commit reaches Vercel production READY and live smoke checks pass.

## Acceptance record

- Frozen M7 parent: `1c168ae2d5bed9dbc9adef87b67771c6942db468`
- Accepted M8 implementation head: `942a538f658f1d8f010c06dd9b5e3996821141ed`
- PR: `#9 — M8: Application Passport + Funding Command Center`
- Merge commit: `47e39328ea8751f7e4caa409e179937a5f47a5c9`
- Exact-head pull-request CI run: `38557987987` (run #363)
- Typecheck: **PASS**
- Lint: **PASS** with zero errors; repository carried 16 pre-existing warnings in files M8 did not modify
- Production build: **PASS**
- Production-start smoke: **PASS**
- Full Playwright/unit validation: **PASS — 321/321 tests**
- M8 Passport known/missing/age-review semantics: **PASS**
- M8 Passport no-expiry/no-validation claim semantics: **PASS**
- M8 private priority vs application-readiness separation: **PASS on mobile and desktop**
- M8 legacy CV builder and Interview practice navigation regressions: **PASS on mobile and desktop**
- M7 evidence-aware eligibility and uncertainty regressions: **PASS**
- M7 warning-listing exclusion and commercial-neutrality regressions: **PASS**
- M7 personalization boundary and deterministic private-priority regressions: **PASS**
- M5 evergreen/search/indexability regressions: **PASS on mobile and desktop**
- M6 discovery/share regressions: **PASS on mobile and desktop**
- Scope diff from M7 parent: **9 changed files; no database, payment, public-ranking or M9 execution implementation**
- PR review threads: **no unresolved inline review threads before merge**

During acceptance review, two issues were corrected before merge: warning listings were changed to bypass matching/priority scoring entirely, and the established Recommendation letters/CV builder/Interview practice entry points were preserved in the new Command Center. Superseded CI runs were not used for acceptance; only run `38557987987` on the final accepted head qualified the merge.

## Production release

This closure commit is the approved M8 production release trigger. The release is not considered production-accepted until Vercel reports the exact closure commit READY and live smoke checks pass.

Any production-only defect must reopen M8 or be fixed by a bounded M8 closure hotfix. M9 must not begin before that production acceptance is complete.
