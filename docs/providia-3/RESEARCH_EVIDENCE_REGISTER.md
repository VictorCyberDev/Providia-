# Research and evidence register

| ID | Source / method | Finding | Strength | Decision |
|---|---|---|---|---|
| E-001 | GitHub metadata | Production branch is unprotected with no required checks | High | Add enforced release controls |
| E-002 | Actions run 44294624714 | Build passes; 57 Playwright failures | High | Freeze acceptance and repair |
| E-003 | Playwright artifact 14425556538 | 17% displayed as 1700% | High | Normalize UI percentage and regress |
| E-004 | Source reconciliation | Application Passport CTA opened Opportunity Passport | High | Separate routes |
| E-005 | Production browser | Landing communicates verification, preparation, and safety | High | Preserve trust architecture |
| E-006 | Production route audit, 18 Nov 2026 | Scholarships, opportunities, Learn, careers, Today, pricing, login, and signup render; auth routes are noindex | High | Record route truth; continue authenticated and data-quality validation |
| H-001 | Product hypothesis | Three Paths pilots can validate learning commerce | Hypothesis | Require real paid-pilot evidence |
| H-002 | Strategic hypothesis | Meaningful progress predicts retention better than views | Hypothesis | Instrument and validate |

## Added evidence: 19 November 2026

| ID | Source / method | Finding | Strength | Decision |
|---|---|---|---|---|
| E-007 | Vercel project and deployment API | `dpl_FmEMXFHCigUEtfh9gEc8YFeVyZTf` READY, aliases include `providia.app`, SHA `045aab2` | High, infrastructure | Replace stale SHA/deployment assertions; do not claim route-level end-to-end acceptance |
| E-008 | Production Supabase read-only aggregate, 19 Nov | 260 auth users, 16 Learn enrollments, zero assessments/completions, one completed lesson | High for counts; low for motivation | Prioritize first practical outcome, diagnose learning completion funnel rather than assuming course volume fixes retention |
| E-009 | Production Supabase profiles and payment aggregates | Seven Plus profiles are six trial + one admin; one successful recorded NGN payment of ₦5,500 | High for database labels; gateway unverified | Separate entitlement, active access, trial and collected-money reporting |
| E-010 | Production Supabase opportunity source metadata | 117 live, 41 older than 21 days; zero live records explicitly mark officialSource confirmed | High for field values, not external validity | Add verified-source editorial controls and a stale-verification queue before implying all live rows are verified |
| E-011 | Google Search Central: https://developers.google.com/search/docs/fundamentals/creating-helpful-content | Ranking guidance prioritizes original, satisfying, people-first material; fabricated expertise is deceptive | High publisher guidance; ranking uncertain | Require current original scholarship decisions and genuinely useful calculators; reject country-swapped thin SEO pages; test signup vs quality |
| E-012 | Dunlosky et al. (2013), https://pubmed.ncbi.nlm.nih.gov/26173288/ | Review identifies practice testing and spaced study among broadly useful learning strategies | High scientific review; course-specific benefit untested | Make retrieval checks and spaced follow-ups testable in the first completed Path, never advertise guaranteed skills or income |
| E-013 | Paystack: https://paystack.com/docs/payments/verify-payments/ and https://paystack.com/docs/payments/webhooks/ | Payment verification plus signed webhook and idempotent fulfillment are required for dependable delivery | High official integration guidance; live account unverified | Keep new course purchases gated pending orders, reconciliation, entitlements and refunds proof |
| E-014 | GitHub code inspection | Explore already reads runtime Supabase; Applications, Application OS and Statement used bundled `getOpportunity()`/`oppFor()` | High source comparison; browser behavior unverified | Reconcile catalogue dependency and test live-only IDs end-to-end |
| H-003 | Product hypothesis, not a customer result | First useful application save or meaningful first lesson may predict D7 better than browsing | Hypothesis | Instrument source→save/apply/lesson→D7 cohort with consent and a predefined experiment guardrail |
