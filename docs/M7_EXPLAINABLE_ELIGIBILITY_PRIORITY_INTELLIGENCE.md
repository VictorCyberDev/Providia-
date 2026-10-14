# M7 — Explainable Eligibility + Priority Intelligence

Status: **IN PROGRESS**

## Frozen parent

M7 starts from the closed M6 production release:

`175324c860775e406c088d3046be7ed1608d50cf`

Implementation branch:

`milestone-7-explainable-eligibility-priority`

Production remains unchanged until M7 is independently accepted, merged and explicitly released.

## Purpose

Turn Providia's existing deterministic intelligence primitives into a trustworthy answer to two different student questions:

1. **Can I apply?** — explainable eligibility, with uncertainty preserved instead of guessed away.
2. **What should I look at first?** — private, deterministic priority intelligence that helps a student focus without becoming an award-probability score or contaminating public search ranking.

M7 is deliberately not a machine-learning prediction system and does not estimate the chance of admission, selection or funding.

## Baseline audit

The M6 parent already contains useful intelligence infrastructure:

- `src/lib/intel/eligibility.ts` evaluates country, level, CGPA and extra conditions;
- `src/lib/intel/match.ts` produces a deterministic profile-alignment score;
- `src/lib/intel/verification.ts` models fresh/stale/conflicting field checks;
- `src/lib/intel/radar.ts` ranks the signed-in opportunity radar;
- `src/components/intel/WhyPanel.tsx` explains match, uncertainty, readiness and next actions;
- `src/components/opportunity/useMatch.ts` and `src/components/intel/useIntel.ts` bind that logic to the profile and personalization consent.

The audit also found two M7 risks that must be corrected rather than inherited blindly:

1. A visible `% match` can be mistaken for probability even though the implementation says it is only profile alignment.
2. `intelProfileOf()` currently promises that personalization-off uses only country and level, but it still passes goals and constraints into the intelligence layer. M7 must close that consent boundary before adding priority logic.

## Core M7 separation

M7 treats these as separate concepts. They may share inputs, but one must never silently stand in for another.

### 1. Eligibility

Eligibility answers only whether the structured criteria currently support applying.

Target student-facing states:

- **Eligible on confirmed checks** — all decisive criteria we can evaluate are satisfied and the eligibility basis is sufficiently current/confirmed.
- **Not eligible on confirmed checks** — at least one decisive, confirmed criterion is clearly failed by the student's supplied profile.
- **Need more information** — the student's profile is missing data required to evaluate a decisive rule.
- **Needs review** — the listing has unresolved, stale, unconfirmed, conflicting or free-text conditions that prevent a safe yes/no claim.

Rules:

- Missing profile information is never interpreted as a pass or fail.
- `Not eligible` requires an explicit mismatch, not absence of evidence.
- Free-text conditions that Providia cannot evaluate do not become inferred passes.
- A stale, unknown, unconfirmed or conflicting eligibility source cannot produce a strong `Eligible` claim merely because the local structured values happen to match.
- Warning/scam listings are never scored, prioritized or recommended.
- Eligibility is not purchaseable, sponsor-controlled or affected by Providia Plus.

### 2. Personal fit

Fit describes alignment with the student's stated preferences, such as field, opportunity type, funding preference and destination.

Rules:

- Fit is not eligibility.
- Fit is not probability of selection.
- A high-fit opportunity can still be ineligible.
- A low-fit opportunity can still be eligible.
- Unknown factors reduce confidence/coverage rather than being silently imputed.
- M7 may replace or de-emphasize the visible numeric `% match` with bounded explanatory bands if that is needed to prevent probability confusion. Any change must preserve deterministic reasons and regression coverage.

### 3. Private priority

Priority answers: **which eligible or potentially eligible opportunity should this student inspect first?**

Priority is a deterministic logged-in/app ranking layer. It must remain separate from M5/M6 public search ranking.

Allowed inputs include only transparent, user-relevant factors such as:

- eligibility state and certainty;
- current verification/freshness state;
- profile-fit factors the student has consented to use;
- deadline risk;
- explicit user preferences.

M7 must not introduce outcome-probability claims, hidden ML weights, provider payments, sponsorship boosts, ad signals, engagement-maximization signals or opaque behavioral profiling.

Application Passport/readiness expansion remains M8 scope. M7 may continue to display existing readiness information, but it must not turn M8's future Passport into a hidden priority dependency.

## Personalization and consent boundary

When `Personalise my matches` is OFF:

- the intelligence layer may use only the minimum non-personalized profile inputs already allowed by the existing consent design: country and level;
- field/course, CGPA, goals, funding constraints and destination preferences must not affect fit or priority;
- no preference-derived factor may remain in the explanation merely because it was previously stored on the device.

When personalization is ON, only explicitly stored profile/preferences may be used. M7 does not add inferred sensitive traits or third-party enrichment.

## Verification and provenance boundary

M3 remains authoritative for strict verification semantics.

M7 must not:

- promote legacy `trust: "verified"` into strict M3 verification by itself;
- treat an official URL alone as sufficient evidence;
- override conflicting or stale verification state;
- mutate editorial/provenance records from the browser;
- weaken the M3 source/evidence/reverification gates.

The compatibility `verification` projection in the current frontend may be used to present uncertainty, but M7 may not manufacture stronger provenance than the underlying system actually has.

## Public-search boundary

M5 and M6 remain authoritative for public discovery and indexing.

M7 must not change:

- public `/scholarships` deterministic ranking contracts;
- evergreen Provider → Programme → Cycle canonical identity;
- arbitrary search/filter `noindex, follow` behavior;
- sitemap ownership;
- Search Surface Compiler behavior;
- query ownership/cannibalization rules;
- public ranking because of a user's private profile.

Personalized priority belongs only to signed-in/private product surfaces.

## Commercial neutrality

No M7 ranking or eligibility decision may use:

- sponsorship;
- advertising spend;
- affiliate economics;
- Providia Plus status;
- provider commercial relationship;
- pay-to-rank or pay-to-verify signals.

Commercial labels may continue to be displayed independently, but they cannot alter eligibility, fit or priority.

## First implementation slice

The first bounded M7 slice is a consent-boundary hardening pass:

1. fix `intelProfileOf()` so personalization-off truly strips fields/course, CGPA, goals and constraints;
2. add a focused regression test proving stored preferences cannot leak into the intelligence profile when personalization is off;
3. keep all M5/M6 public-search behavior unchanged;
4. make no database migration, Supabase privilege, M3 editorial or production change.

This slice intentionally does **not** yet replace the existing match score or activate the final M7 priority model. Those require their own acceptance slice after the consent boundary is green.

## Planned implementation slices

### M7A — consent + semantic baseline

- close the personalization leakage;
- freeze eligibility/fit/priority vocabulary;
- add deterministic unit coverage for consent and uncertainty.

### M7B — evidence-aware eligibility

- gate strong eligible/not-eligible claims on sufficiently trustworthy rule basis;
- distinguish missing profile information from stale/conflicting listing evidence;
- make every decisive result explainable by dimension and source;
- preserve safe fallback when requirements are free text or cannot be evaluated.

### M7C — explainable private priority

- introduce deterministic priority bands/order for signed-in private surfaces only;
- publish the factors/reasons used for each result;
- ensure paid/sponsored status is excluded by construction;
- ensure public M5/M6 ranking remains byte-for-behavior compatible unless a separate regression-approved display change is required.

### M7D — UX + adversarial acceptance

- update cards/radar/article explanations without probability-like copy;
- test missing data, stale evidence, conflicting evidence, ineligible cases, warning listings, personalization off/on, mobile/desktop and accessibility;
- regression-test M3 verification semantics and M5/M6 discovery/indexability.

## Acceptance gates before M7 can close

M7 cannot leave Draft or be merged until all of the following are true:

- exact-head typecheck PASS;
- lint PASS with zero new errors;
- production build PASS;
- full Playwright/unit suite PASS;
- deterministic repeated-input tests PASS;
- personalization-off leak tests PASS;
- explicit not-eligible-evidence tests PASS;
- missing-data-is-not-a-fail tests PASS;
- stale/conflicting eligibility-source tests PASS;
- warning-listing exclusion tests PASS;
- commercial-neutrality tests PASS;
- public M5 search ranking/indexability regressions PASS;
- M6 discovery/share regressions PASS;
- no new browser database privilege;
- no production deployment until accepted and explicitly released.

## Preserved milestone boundaries

M7 does not start:

- M8 Application Passport + Funding Command Center expansion;
- M9 Application OS;
- M10 lifecycle/retention automation;
- M11 newsroom;
- M12 scam network expansion;
- M13 global growth engine;
- M17 localization;
- M18 public API/agent ecosystem.

## Current state

M7 is **started, not complete**.

Frozen M6 parent:

`175324c860775e406c088d3046be7ed1608d50cf`

Current branch:

`milestone-7-explainable-eligibility-priority`

Production remains on the closed M6 release until M7 closure is separately authorized and verified.
