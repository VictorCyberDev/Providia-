# Providia 3.0 — preserve / extend / repair / integrate / build matrix
Checkpoint: 2026-11-21. This is an observed source inventory, not M00–M15 acceptance.

| Surface and exact source | Decision | Observed contract and evidence | Precise next acceptance |
|---|---|---|---|
| `src/components/ui/Logo.tsx` | PRESERVE | Single-stroke P plus four-point star, green token; no mark replacement | Three founder-selectable directions with real mobile/desktop implementations |
| `design/tokens.css`, `design/tokens-product.css`, `src/app/globals.css` | EXTEND | Existing token roots are documented; full component/runtime checks pending | Token/contrast/keyboard/visual QA |
| `src/components/auth/Country.tsx` | REPAIR | IP suggestion populates draft with `countrySource: "ip"` without explicit confirmation | Explicit manual confirm across all identity methods and server validation |
| `src/components/auth/screens/SignupDetails.tsx` | REPAIR | Email details previously could continue with an IP-derived suggestion alone | This branch requires deliberate choice before email step progression; browser tests pending |
| `src/components/auth/Google.tsx` + `src/components/auth/finishGoogle.ts` | REPAIR | New Google account can be completed with unconfirmed or empty draft country | OAuth-safe country-completion screen, account reconciliation and server enforcement |
| `src/components/auth/session.ts` | EXTEND | `completeSignup` accepts draft country without enforcement; client demo state is not server country confirmation | Validate stored ISO country and affirmative confirmation at durable account boundary |
| `src/components/onboarding/Onboarding.tsx` | EXTEND | Five intent pathways and existing progress preserved | Block only profile completion requiring country, not public browsing; first-value tests |
| `src/lib/store.ts` | PRESERVE | v2 local profile, application/letter/Vault, consents and progress persist | Non-destructive legacy completion/backfill; no storage reset |
| `src/data/runtime.ts` | INTEGRATE | Existing live opportunity runtime is already wired through PR #33/#34 | Verify source quarantine/cycle freshness with live authenticated flows |
| `src/app/api/mcp/route.ts`, `src/lib/mcp/server.ts` | INTEGRATE | PR #34 stages runtime provenance and trust status | Protocol/client proofs with real ChatGPT and Claude sessions |
| `learn_*` Supabase tables and `learner_evidence` | REPAIR | 16 enrollments, 19 sessions and zero course completions per 2026-11-21 table metadata | Authenticated lesson/checkpoint/project flow before 100-course publication |
| `growth_runs`, `growth_events`, `analytics_events` | REPAIR | Existing growth/analytics data; do not duplicate collectors | Consent audit, exact cohort SQL, original recovery worker receipts |
| `payments` and Paystack integration | EXTEND | Existing Plus functionality; no proven new one-time Paths purchase-to-entitlement flow | Provider sandbox, idempotency, refund and ledger tests |
| PR #36–#39 university material | PRESERVE | 350 neutral university entries are not 350 licensed official stationery documents | Preserve license gate; never publish unapproved third-party marks |

Do not REMOVE anything as a stylistic shortcut. No deletions are authorized in this checkpoint.

## Live evidence
- Vercel production READY: `dpl_HkVYaEnutsTL4S5T7EFo71tJ94XY`, `14b7d43c2c167edb3bb89a62c34823472ab053d5`.
- Integration PR #34 at inspection: `588888b316be5ba2aa65cf7021916dfe9abddf92`, draft/open/unmerged.
- GitHub exact-head workflows 44725615688 and 44725615623 show failure with `steps=null` and `logs_url=null`; these are not executed test failures or test passes.
- Supabase public table metadata: 262 profiles, 17,068 analytics_events, 16 learn_enrollments, 19 learn_learning_sessions, zero learn_course_completions; migrations include 2026-11-20 scholarship strict-source intake.
- `profiles.country` is `text NOT NULL`, but NOT NULL alone cannot prove a nonempty or user-confirmed ISO country; do not infer completed server enforcement.

## Release decision
NO-GO: no PR #34 merge, production mutation, migration, paid integration, or 100-course publish was performed in this checkpoint. New M04 work is an isolated stacked branch and remains IMPLEMENTED_UNVERIFIED until authenticated tests.
