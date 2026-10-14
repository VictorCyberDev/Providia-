# M8 — Application Passport + Funding Command Center

Status: **IN PROGRESS**

## Frozen parent

M8 starts from the closed M7 production release:

`1c168ae2d5bed9dbc9adef87b67771c6942db468`

Implementation branch:

`milestone-8-application-passport-command-center`

## Purpose

M8 converts Providia's existing private profile, Vault, application-readiness and M7 intelligence primitives into two bounded student surfaces:

1. **Application Passport** — what reusable application evidence do I already have, what is missing, and what old evidence should I review?
2. **Funding Command Center** — among opportunities I have privately saved or started, what needs attention first and how ready is the application evidence?

M8 is an organization/readiness milestone. It does not execute applications.

## Architecture

### Application Passport

The Passport is a deterministic private read model over the existing local profile, Vault and CV state. It does not create a second file store or copy documents into a new persistence model.

Evidence states are intentionally narrow:

- **Ready** — the fact/file is present in the existing private state;
- **Missing** — the fact/file is not present;
- **Review** — a Vault file was added more than one year ago and should be checked for currency.

`Review` is only an age reminder. It is not a claim that a document expired, is invalid, or will be rejected. `Ready` is also not a verification or acceptance claim.

### Funding Command Center

The existing private `/app/applications` surface becomes the Funding Command Center and combines:

- privately saved opportunities;
- started/submitted application state;
- M7 evidence-aware eligibility;
- M7 private priority;
- deadline risk;
- canonical application readiness from requirements, Vault, letters and CV.

The Command Center preserves the M7 personalization boundary. When personalisation is off, M7 continues to receive only the profile fields permitted by that contract.

Warning listings may remain visible if the student saved/started them, but they are not scored or prioritized.

Public discovery/search ordering is unchanged.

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
9. Mobile and desktop M8 interaction/accessibility acceptance passes.
10. M5/M6 canonical/indexability/share regressions remain green.
11. Scope diff contains no M9 application-execution implementation.
12. After merge, the exact approved release commit reaches Vercel production READY and live smoke checks pass.

## Acceptance record

Pending exact-head CI, merge and production acceptance.
