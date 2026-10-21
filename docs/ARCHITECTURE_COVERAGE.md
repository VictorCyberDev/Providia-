# Architecture coverage (Phase 0 baseline)

Frozen 2026-10-21 from repository and read-only Supabase metadata. Status is judged on semantics, not file names. No code was changed.

## Baseline

| Item | Value |
|---|---|
| Production branch | `claude/modest-pascal-y5o1bu` |
| Production HEAD | `05e107d` ("chore: close M10 and deploy approved release [deploy]") |
| Open PRs | none |
| Unmerged branches | `r0-global-readiness` (+11), `r0-1-truthfulness` (+21), `r0-2-claims` / `r0-3-truthfulness` (+27, same chain, linear). `tmp-do-not-use` and `milestone-5-production-closure-fix` are behind production. |
| Latest repo migration | `0035_m3_verification_basis_invalidation.sql` (36 files, `0000`–`0035`). Next free number: `0036`. |
| Live Supabase project | `Providia` (`lspjcibznfeqvwoqpquz`), 193 profiles, 185 `user_state` rows, 1 payment |
| Stack | Next 16.3.6, React 19.2.8, Supabase, Paystack, Groq (`openai/gpt-oss-120b`) |
| CI | `.github/workflows/ci.yml`: `npm ci`, `typecheck`, `lint`, `build`, `next start`, `npm run test:e2e`. No deploy step. |
| Deploy | Vercel from the production branch; commits need `[deploy]` in the message (Ignored Build Step). Daily 04:30 UTC rebuild via deploy hook. |
| Tests | 340 Playwright tests in 31 files (166 `unit` project, rest `mobile-chromium` + `desktop`) |
| Baseline result | `typecheck` clean. `lint` 0 errors, 17 warnings. `unit`: 163 pass, 3 fail on a bare checkout, 166/166 after `prebuild` regenerates the catalogue (known, `BACKLOG.md` on R0 branches). E2E not run here. |

## Coverage

| Architecture | Status | Evidence | Missing | Action |
|---|---|---|---|---|
| R0 production hardening | PARTIAL | Built on `r0-*` branches (honest claims, `paymentsLive()`, `/methodology`, single sitemap, JSON-LD). `docs/RELEASE.md` on `r0-2-claims` has the release checklist. | Not merged. Owner sign-offs listed there (legal wording, Paystack live key, titles) are open. | Owner decision: release R0.2 before M13, or branch M13 from current production. |
| G0 Growth measurement | PARTIAL | First-party `analytics_events` (0013), `/api/t`, `analytics_report`, `/admin/insights`. | No conversion funnels, cohorts or decision layer beyond reports. | Reuse. Extend event names only. |
| G1 market-cell / intent | MISSING | No match in `src`, `supabase`, `docs`. | Everything. | Not a prerequisite for M13/M14. Defer. |
| M11 Authority + Demand | MISSING | No match. Change events exist (M3) but nothing publishes verified changes. | Everything. | Defer. |
| M12 Provider Network Lite | MISSING | No provider claim/verify tables. Provider identity exists (M2 `opportunity_providers`). | Everything. | Defer. |
| M13 Career Intelligence | MISSING | Closest: `src/lib/intel/readiness.ts` (document readiness per opportunity, not career), `goals.ts` (opportunity-type goals). | Career/skill graph, requirements, skill state, evidence, readiness, UX. | Do not duplicate `intel/readiness` or `goals`; name new objects distinctly. |
| M14 Providia Learn | MISSING | No learning tables or routes. AI exists only as stateless Groq routes (`/api/ai`, `/coach`, `/assist`) with `ai_take` limits. | Everything. | Blocked on M13. |

## The 34 parts (initial marking, to be re-verified after M14)

| # | Part | Status |
|---|---|---|
| 1–3 | North star, non-goals, journey | CLOSED (documents only; this file and `PRODUCT-RULES.md`) |
| 4 | Identity (M2) | PARTIAL (Provider → Programme → Cycle exists and is populated; user identity is `profiles` + `user_state` jsonb) |
| 5 | Truth/Evidence (M3) | PARTIAL (tables and gates exist; live `opportunity_sources` and `opportunity_fact_evidence` hold 0 rows) |
| 6 | Compiler (M5) | CLOSED (`src/lib/search`, M5 tests) |
| 7 | Opportunity intelligence (M7) | CLOSED (`src/lib/intel`, M7 tests) |
| 8 | Passport (M8) | CLOSED (`intel/passport.ts`, M8 tests); stored in client state synced to `user_state`, not relational |
| 9 | Application OS (M9) | CLOSED (`intel/application-os.ts`, M9 tests) |
| 10 | Lifecycle (M10) | CLOSED (`src/lib/retention`); in-app notices only, no push, routine actions mostly unwired (`BACKLOG.md`) |
| 11 | Growth plane | PARTIAL (see G0) |
| 12 | G1 | MISSING |
| 13 | M11 | MISSING |
| 14 | M12 | MISSING |
| 15 | M13 | MISSING |
| 16 | Canonical curriculum | MISSING |
| 17 | AI lecturer | MISSING (Groq routes exist for drafting/coaching only) |
| 18 | M15 | MISSING |
| 19 | Work simulations | MISSING |
| 20 | M16 | MISSING |
| 21 | Next best action | PARTIAL (`intel/next-action.ts`, scholarship-scoped) |
| 22 | Career Twin | MISSING |
| 23 | Local + international | PARTIAL (R0 removes Nigeria-first claims but is unmerged; NG default remains per `BACKLOG.md`) |
| 24 | AI as horizontal skill | MISSING |
| 25 | Public learning surfaces | MISSING |
| 26 | Core data objects | PARTIAL |
| 27 | Explainable readiness | PARTIAL (document readiness only) |
| 28 | Entry points | PARTIAL (scholarships and opportunities only) |
| 29 | Business model | PARTIAL (Plus via Paystack; wording fixes pending in R0) |
| 30 | B2B | DEFERRED |
| 31–33 | Order, first vertical, rules | CLOSED as governance |
| 34 | Final system | MISSING (M13–M16) |

## Invariants M13/M14 must preserve

- Payments: `src/lib/paystack.ts`, `src/lib/plan-server.ts`, `payments` table, `/api/pay`, `/api/plus`. Career and learning must not read or write them.
- Auth and `user_state`: row-level security `auth.uid() = user_id` (0007). Admin gate in `src/proxy.ts`.
- Vault bucket policies (0007). Account deletion grace period.
- M2/M3 tables and triggers. M5 canonical, sitemap and robots behaviour. `/app`, `/api`, `/admin` stay `noindex` via the proxy.
- M7 eligibility and M8 passport semantics. Unknown stays unknown.
- Analytics: `analytics_events.kind` is limited to `view|time|event`, so new events are new `name` values, not a schema change.
- AI: key server-side only, `ai_take` daily allowance and `ai_take_feature` monthly limits.
- No feature-flag system exists. `src/lib/config.ts` has env constants only (`AI_ON`, `DEMO_MODE`). M13 needs a server-side flag mechanism first.

## Findings that block M13 (see report)

1. **Migration ledger drift.** Live ledger has 26 entries. It has `account_method_lookup` and `inbox_messages`, which are not in the repo. It has no entries for repo `0007`–`0017`, though their objects exist (`user_state`, `analytics_events`, `payments`, `letter_shares`, and others). The live ledger cannot confirm which repo migrations were applied.
2. **R0 is built but unmerged**, and touches `payments.ts`, `paystack.ts`, `intel/*`, `sitemaps.ts` and the pricing page.
3. **Bare-checkout unit failures (3)** from a stale committed catalogue.
4. **No flag mechanism, and no relational Passport.** Skill evidence "extending Passport" has no relational base; Passport is derived client-side from `user_state`.
