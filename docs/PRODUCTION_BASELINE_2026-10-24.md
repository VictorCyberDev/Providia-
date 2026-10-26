# Production baseline — 2026-10-24

Aggregate, non-sensitive. Read-only inspection; nothing in production was changed to produce this.
Sources: GitHub (repo + branches), Vercel (deployments), Supabase `Providia` project (read-only SQL), repo at `05e107d`.

## Code and deployment

| Item | Value |
| --- | --- |
| Repository | `VictorCyberDev/Providia-` |
| Production branch | `claude/modest-pascal-y5o1bu` |
| Production HEAD | `05e107d3769480f842983a8efbda4683f2756aca` ("close M10 … [deploy]") — unchanged since the directive was written |
| Latest production deployment | `dpl_ETjBrxwtbQ8k82Y2TiZu29rQGCxo`, state READY, built from `05e107d` |
| Open PRs | none |
| Branches ahead of production | `r0-2-claims` (27 commits; linear descendant of production and of `r0-global-readiness` and `r0-1-truthfulness`, so those two add nothing of their own), `ccr-ce6266a1-n7f2sg` (2 docs commits, migration forensics), `r0-3-truthfulness` (same SHA as `r0-2-claims`). `tmp-do-not-use` is not ahead. |
| CI | `.github/workflows/ci.yml` (typecheck, lint, build, production-start, Playwright) and `m3-supabase-local.yml` |
| Deployment convention | Vercel Git integration on the production branch; `[deploy]` closure commits (see `docs/DAILY-OPPORTUNITIES.md`, `docs/RELEASE.md` on `r0-2-claims`) |

## Database (project `Providia`, eu-west-1, ACTIVE_HEALTHY, Postgres 17)

Migration ledger: 26 versions applied live (through `m3_verification_basis_invalidation`). The repo holds `0000`–`0035`. The ledger names differ from the repo file names and the live ledger has no entries for repo `0007`–`0017`; this is the known historical drift (P3). Two live-only names (`account_method_lookup`, `inbox_messages`) have no repo file.

| Measure | Value |
| --- | --- |
| Users (`profiles`) | 201 |
| `plan = 'plus'` rows | 2 |
| Plus currently active by `plus_until` | 0 |
| Plus currently active by `paid_until` | 1 |
| Trial used | 1 |
| Payments | 1 (Paystack, success, NGN) |
| Current payment model | One-time prepaid Plus months (`payments.months`, `apply_paystack_payment` RPC). No subscription, plan or authorization tables exist. |
| `user_state` rows | 193 |
| Opportunity providers / programmes / cycles | 95 / 97 / 97 |
| Cycles by status | live 74, expired 22, rejected 1 |
| Cycles with deadline in the past | 22 (all marked expired) |
| Cycles with a future deadline | 75 |
| Cycle verification state | `source_confirmed` 97 (all) |
| `opportunity_sources` | **0** |
| `opportunity_source_snapshots` | **0** |
| `opportunity_fact_evidence` | **0** |
| `opportunity_change_events` / `change_reviews` | **0 / 0** |
| Editorial state / events | 97 / 97 |
| Legacy `collected_opportunities` | 97 |
| `collected_posts` | 1,857 (added 96, duplicate 80, rejected 1,681) |
| Scheduled jobs (pg_cron) | `collector-discover` (every 6 h), `collector-process` (every 10 min), `collector-daily` (04:30 daily), `uptime-check` (every 10 min) — all active |
| Last discovery post seen | 2026-10-24 12:08 UTC |
| Last process run | 2026-10-24 12:10 UTC |
| Last catalogue change / deploy hook | 2026-10-24 04:30 UTC / 04:30 UTC |
| Last opportunity added | 2026-10-23 06:20 UTC |
| Letterhead claims | 23 |
| Errors in last 7 days (`error_events`) | 6 (last 2026-10-22) |

RLS is enabled on every public table listed.

## Findings that shape the plan

1. **M3 is built but not operating.** Verification state says `source_confirmed` for all 97 cycles while there are zero sources, snapshots and fact-evidence rows. Under the directive's rule that evidence must back material facts, this is a truthfulness gap, not a feature gap. P2 must populate evidence from real source checks; it must not backfill evidence that was never observed.
2. **The collector is alive.** Discovery and processing ran today, so inventory is not frozen. The collector writes the legacy `collected_*` tables and syncs into the domain tables; it does not record observations. Freshness work should extend it rather than replace it.
3. **Billing is entirely one-time.** There is nothing recurring to migrate, and nothing to silently convert. Existing prepaid days are the legacy-prepaid class and must be preserved.
4. **Acquisition is almost entirely non-autonomous or unattributed.** Last 30 days, distinct visitors on `view` events: direct/unknown 702, organic search 33, UTM-tagged 15, referral 4. Organic search plus referral is about 5% of visitors. "Direct/unknown" mixes founder shares with untagged links, so this is an upper bound on founder-dependence and the first AAR number is not yet trustworthy until G0 attributes channels properly.
5. **Geography is concentrated.** NG 633 of 743 visitors in 30 days (about 85%). This is the overconcentration case the directive says to investigate.
6. **Search Console and Paystack dashboards are not reachable from this environment.** No Search Console connector or Paystack credentials are attached, so indexed-URL counts, search queries and webhook delivery health are not in this baseline. They are listed as unknown, not estimated.

## Not measured here

Indexed public page inventory, Search Console traffic, Paystack webhook health, Vercel runtime error volume (only `error_events`), schema fingerprint (to be produced by the P3 reconciliation), active-user definition (no agreed definition exists; `analytics_events` visitors are the proxy).

## Autonomous Acquisition Rate (first reading)

AAR = autonomous activated users / all new activated users. It cannot be computed honestly yet: activation is not defined in analytics, and channel attribution cannot separate founder shares from untagged organic. G0 defines both. Until then the figure to track is organic-search + referral share of distinct visitors, currently about 5%.
