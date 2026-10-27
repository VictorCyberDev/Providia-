# Providia Localization System

## Model

Localization is multi-dimensional, not a `country` switch.

- **Interface:** language, locale, direction.
- **Person:** voluntarily supplied citizenship(s), legal residence(s), study country.
- **Education:** education system, qualification, institution, level, grading scheme, relevant exams/status.
- **Goals:** destination countries, desired level, field, funding preference, career interests.
- **Display:** timezone, date/time format and display currency.
- **Opportunity:** host/destination, eligibility citizenship/residence, accepted qualifications, required scores/evidence, funding, deadline, source and verification.

Anonymous default is `WORLDWIDE`. IP, name, phone, timezone, device locale and referral source do not become identity facts.

## Education rule

`country !== educationSystem`.

Providia asks what applies. Structured rules connect **education context + opportunity requirements → missing evidence/questions**. Country may narrow useful choices but never forces one qualification/exam.

## Initial supported fixtures

- Nigeria: WAEC, NECO, university CGPA; JAMB is optional/relevance-driven.
- India: CBSE, ISC, state board, IB, Cambridge, university CGPA; JEE is optional/relevance-driven.
- United States: high-school GPA, college GPA, AP/IB; SAT/ACT only when relevant.
- United Kingdom: GCSE, A-levels, Scottish qualifications, BTEC, IB and university classifications.
- International: IB and Cambridge pathways remain selectable independent of nationality.

The registry is extensible data; React pages must not hard-code country condition trees.
