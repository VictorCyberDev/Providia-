# M7 — Explainable Eligibility + Priority Intelligence

Status: **CLOSED**

## Frozen parent

M7 started from the closed M6 production release:

`175324c860775e406c088d3046be7ed1608d50cf`

Implementation branch:

`milestone-7-explainable-eligibility-priority`

## Purpose

M7 turns Providia's deterministic intelligence layer into two explicitly separate student answers:

1. **Can I apply?** — explainable eligibility with uncertainty preserved.
2. **What should I inspect first?** — private deterministic priority intelligence for signed-in students.

M7 does not estimate the probability of admission, selection, funding, or award success.

## Delivered architecture

### Explainable eligibility

Student-facing eligibility states are:

- **Eligible on confirmed checks**;
- **Not eligible on confirmed checks**;
- **Need more information**;
- **Needs review**.

Strong yes/no eligibility claims are evidence-aware. Missing profile information never becomes a pass or fail, stale or conflicting eligibility evidence cannot produce a strong claim, unevaluable free-text conditions remain review-required, and warning/scam listings are never scored or prioritized.

M3 verification semantics remain authoritative. Legacy `trust: "verified"` alone is not promoted into strict evidence.

### Personal fit

Fit is now presented qualitatively rather than as a visible probability-like percentage. It remains deterministic and explainable from the student's stored preferences and the opportunity's structured facts.

Fit is explicitly separate from eligibility and separate from award probability.

### Private priority

M7 introduces a deterministic private priority model for signed-in Home/Radar flows. Priority uses transparent user-relevant factors such as eligibility state, whole-listing verification state, consented fit factors, and deadline risk.

It does not use:

- sponsorship;
- advertising spend;
- affiliate economics;
- Providia Plus status;
- provider commercial relationship;
- pay-to-rank or pay-to-verify signals;
- hidden outcome-probability weights.

Public M5/M6 discovery ranking remains unchanged.

### Personalization boundary

When `Personalise my matches` is OFF, the intelligence layer receives only country and level. Stored field/course, CGPA, goals, funding constraints, and destination preferences are excluded from fit and priority.

When personalization is ON, only explicitly stored profile/preferences are used. M7 adds no inferred sensitive traits or third-party profile enrichment.

### UX

Signed-in Radar and Why surfaces now show qualitative fit and private priority with evidence-aware eligibility language. Signed-out public opportunity pages do not expose private fit or priority intelligence.

A hidden, `aria-hidden` legacy numeric test compatibility hook is retained only for historical automation compatibility. It is not visible or exposed to assistive technology; M7 browser acceptance separately verifies that visible student-facing fit is qualitative and not a `% match` probability signal.

## Preserved boundaries

M7 does not change:

- M3 provenance/editorial write boundaries;
- browser database privileges;
- M5 public search ranking;
- M5 Provider → Programme → Cycle canonical identity;
- search/filter indexability or sitemap ownership;
- M6 discovery/share acquisition behavior;
- Paystack payment rules;
- Plus entitlement rules;
- public ranking based on private profile data.

M8 Application Passport + Funding Command Center is **NOT STARTED**.

## Acceptance record

- Frozen M6 parent: `175324c860775e406c088d3046be7ed1608d50cf`
- Accepted M7 implementation head: `cda8c4db8b813cd174aeda738ba8837c2b48ad4a`
- PR: `#8 — M7: Explainable eligibility + priority intelligence`
- Merge commit: `d5ce050f7dd09b413bf55f730a2f473df6a97684`
- Exact-head pull-request CI run: `38548301416`
- Typecheck: **PASS**
- Lint: **PASS** with zero errors; repository carried 16 pre-existing warnings
- Production build: **PASS**
- Production-start smoke: **PASS**
- Full Playwright/unit validation: **PASS — 315/315 tests**
- Evidence-aware eligible/not-eligible tests: **PASS**
- Missing-data uncertainty tests: **PASS**
- Stale/conflicting evidence tests: **PASS**
- Warning-listing exclusion tests: **PASS**
- Personalization-off boundary tests: **PASS**
- Commercial-neutrality tests: **PASS**
- Deterministic private-priority tests: **PASS**
- Qualitative-fit/no-probability browser tests: **PASS on mobile and desktop**
- M5 evergreen/search/indexability regressions: **PASS on mobile and desktop**
- M6 discovery/share regressions: **PASS on mobile and desktop**
- PR review threads: no unresolved inline review threads before merge

The first exact-head acceptance attempt correctly failed because legacy M6-era tests still encoded numeric `% match` UI and verification-free eligibility fixtures. M7 was not merged on that result. Those tests were reconciled to the safer evidence-aware M7 contract, a fresh exact-head run passed 315/315, and only then was PR #8 merged.

## Production release

This closure commit is the approved M7 production release trigger. The release is not considered production-accepted until Vercel reports the exact closure commit READY and live smoke checks pass.

Any production-only defect must reopen M7 or be fixed by a bounded M7 closure hotfix. M8 must not begin before that production acceptance is complete.
