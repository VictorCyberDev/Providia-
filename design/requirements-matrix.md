# Requirements Matrix

This document governs how Providia may use market and education-requirement research.

The locked rule is **country ≠ education system**. A country may narrow useful choices or provide market-specific guidance, but it must never select a qualification, grading scheme, entrance exam, citizenship, residence or eligibility fact for a person.

The historical research dataset remains in `design/requirements-matrix.json`. It contains real market terminology and source notes gathered for Nigeria, Ghana, Kenya, South Africa, India, the United Kingdom, the United States, Canada, Germany, Australia and China. Treat that dataset as **research/reference material**, not executable personalization rules.

## Product source of truth

New product flows use:

- `src/domain/localization/model.ts` for separate interface/person/education/goals/display dimensions;
- `src/domain/localization/education.ts` for education systems and qualifications;
- `src/domain/localization/profile.ts` for explicit study-country, citizenship and legal-residence boundaries;
- opportunity requirements to decide which additional exam or evidence questions are relevant.

`src/data/matrix.ts` is retained only as a backward-compatible helper for older surfaces. Its `onboardingPlan(country, level)` deliberately ignores country and cannot inject national exams. New work must not build on that API.

## How onboarding works now

1. Start Worldwide. Do not infer nationality, citizenship, residence or education system from IP, name, timezone, locale, phone or referral source.
2. Ask what the person is looking for and their current study level.
3. Let the person choose the education system and qualification they actually use. A voluntarily supplied study country may narrow the selector, but cross-border systems such as IB and Cambridge remain available.
4. Do not ask for JAMB because the person is Nigerian, JEE because the person is Indian, SAT because the person is American, or any equivalent country shortcut.
5. When an opportunity explicitly requires an exam or document that is not already known, ask for that one missing detail: “We need one more detail to check this opportunity properly.”
6. Citizenship/legal residence are requested only when a specific eligibility rule needs them. Study country never substitutes for either.
7. Preserve original grades/CGPA and scale. Do not silently convert or invent equivalencies.

## Representative education paths

These are supported choices, not identity assumptions.

| Context | Valid examples | Important guardrail |
| --- | --- | --- |
| Worldwide | IB, Cambridge, university GPA/CGPA, other structured systems | No inferred home market |
| Nigeria | WAEC/WASSCE, NECO, IB, Cambridge, university CGPA | JAMB only when an opportunity requires it |
| India | CBSE, ISC/CISCE, IB, Cambridge, university CGPA/% | JEE only when an opportunity requires it |
| United States | High-school diploma/GPA, AP/IB where applicable, college GPA | SAT/ACT only when relevant |
| United Kingdom | GCSE, A levels, Scottish Highers/Advanced Highers, BTEC, IB, university classification | Never inject SAT |

The domain model is intentionally extensible. Additional boards, qualifications and grading systems belong in structured localization data, not hard-coded country conditionals inside React components.

## Market research usage

Country/market guidance is legitimate on explicitly scoped market pages when it is useful and maintained. For example, a Nigeria page may explain WAEC/NECO/JAMB context and an India page may explain CBSE/ISC/JEE context. Such guidance must be phrased as conditional (“may require”, “where required”, “depending on your education system/opportunity”) rather than universal.

The historical JSON research may also inform editorial work, but a market row must never be used to populate a person's profile or to decide opportunity eligibility without an explicit corresponding fact from the user or the authoritative opportunity source.

## Verification handling

- A requirement that is not confirmed from an authoritative source is shown as **Needs verification** / **Check the official page**, not as fact.
- A verified item must retain the authoritative source and check timestamp according to Providia's trust model.
- Sponsored placement never inherits verification semantics.
- Raw grade values and scales remain raw; any conversion is clearly labelled as guidance or approximate where applicable.

## Global/content boundary

Classify content before reuse:

- `GLOBAL`: safe for every anonymous visitor.
- `LOCALE`: language/formatting only.
- `MARKET`: scoped country/residency market guidance.
- `EDUCATION_SYSTEM`: qualification/exam/grading guidance.
- `DESTINATION`: host-country/application/visa context.
- `PERSONALIZED`: derived from explicit user context plus opportunity requirements.
- `LEGAL`: factual jurisdiction/company/payment/privacy disclosures.

A market-specific term such as JAMB cannot enter `GLOBAL` content. Legal Nigeria references are not removed merely to make the product look international.

## Acceptance examples

- Worldwide anonymous: no citizenship, residence, study country or education system is assumed.
- Nigeria + Cambridge: Cambridge stays valid; JAMB is not injected.
- India + IB: IB stays valid; CBSE/JEE are not forced.
- United States: SAT/ACT appear only when relevant.
- UK + A levels: UK terminology is used; SAT is not introduced.
- Arabic RTL: layout direction changes while brand identity and semantic order remain coherent.

Automated coverage for these boundaries lives in `tests/unit/localization-global.spec.ts` and `tests/unit/localization-eligibility.spec.ts`, with the global-content contamination gate running during `prebuild`.
