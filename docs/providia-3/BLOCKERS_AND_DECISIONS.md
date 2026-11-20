# Blockers and decisions

Decisions: freeze acceptance while CI is red; separate both Passport products; treat readiness as 0–100 and divide only for `FillBar`; rebase/validate PR #32; do not merge draft Growth/Ambassador work based on volume; add branch protection and required CI.

External dependencies: authorized production account; Paystack sandbox/provider proof; email sender/webhooks; owner-approved ambassador resources/commission policy; real Paths customers; ChatGPT/Claude connections/reviews; legal/privacy/security review for institutions. Continue all independent engineering and research.

## Current blockers (19 November 2026)

| ID | Blocking condition | Evidence | Independent work / next gate |
|---|---|---|---|
| B-001 | Exact-head CI cannot be authenticated as running tests | New Actions runs including 44593958837 show failure with zero executed steps and no logs; older runner completed ~2984 tests | Inspect GitHub runner/account billing/CI before rerun; maintain draft PR |
| B-002 | Live application continuation is only code-implemented | Fixed on PR #34; no real authenticated runtime-only opportunity saved-to-submission browser acceptance | Test with authorized account and real catalogue ID; do not deploy on source-only proof |
| B-003 | Opportunity freshness and verification | 41/117 live collector records >21 days since recorded verification; none explicitly confirmed source in metadata | Editorial provenance audit, re-verification queue and safe user copy |
| B-004 | Learning activation unknown | 16 enrollment rows, one lesson-progress row (completion unverified), zero assessment or course completion | Test new-user Learn journey and instrument drop-offs; user research and syllabus QA |
| B-005 | No verified paid Paths product purchases | Only the existing Plus payments table has one success record | Full order/entitlement/refund architecture and authorized gateway commissioning |
| B-006 | Search Console ownership unconfirmed | Connected GSC request was not successful; PR #37 deployed does not prove indexation | Verify property authorization, inspect sitemap/indexing/impressions using provider |

## 20 November 2026 — Actions quota and release triage

| Gate | Evidence and authorized resolution |
|---|---|
| B-001 — GitHub Actions allowance | Owner confirms 100% of monthly included allowance used. Jobs 44655401621 and 44655880090 contain `steps: null`; no executed steps or logs. Account-level billing not accessible via repository connector. No retry or paid compute authorized. GitHub-hosted runner results do not prove code regressions. |
| B-002 — Independent exact-head testing | Node 22.16.0/npm/git present; isolated container cannot resolve `github.com` to obtain private source, and no authorized full checkout/archive is available. Cannot honestly record npm/typecheck/lint/build/unit/mobile/desktop/SQL PASS. An authenticated isolated runner/Work computer with repository permission is required. |
| B-003 — Authenticated journey | New synthetic localStorage unit/browser tests are staged; actual Supabase-authenticated account saving a live-only opportunity and preserving statement through refresh is not demonstrated. |
| B-004 — Source freshness | User data audit had 41/117 records older than 21 days and no explicit confirmed-official-source status. Staged code removes automatic confirmation inferred from two links; real source rechecks still required. |
| B-005 — M00 release | PR #34 draft and unmerged. Production remains on `14b7d43`, Vercel `dpl_HkVYaEnutsTL4S5T7EFo71tJ94XY`. No production migration or deployment authorized until credible equivalent exact-head tests + data safety + authenticated checks. |

**CI policy:** production-branch pushes plus pull_request events, not duplicate all-branch pushes and pull_request checks. Preserve typecheck, lint, build, university identity/auth authorization, unit, mobile and desktop Playwright gates. Consider merge-queue-specific triggers only when a verified merge queue exists. No test removal for budget savings.

## 20 November 2026 — live source and growth-recovery findings

| ID | Current exact evidence | Safe engineering disposition |
|---|---|---|
| B-007 — historical provider portal advertised as open cycle | Live 2026 NNPC–SNEPCo collector record linked to `/schemes/NNPCLTDSNEPCo25`; provider explicitly says ended August 29, 2025. Provider 2026 campaign is `/schemes/NNPCLTDSNEPCo26` with separate Providia record. | Runtime code now withholds inconsistent provider scheme-year references; do not silently rewrite source record or imply authorized status. Quarantine/review DB record through approved editorial process after staging tests. |
| B-008 — source metadata deficient | 115 live, 44 last checked over 21 days ago, **zero explicit confirmed officialSource** in record JSON. | Do not call unconfirmed records 'verified'. Stage collector metadata fix, recheck official source/deadline, preserve evidence. |
| B-009 — Learn completion truth | 16 enrollments, 19 sessions, one progress row scored 0.3333 and `passed=false`, zero passed lessons, formal assessments or completions. | Trace production auth checkpoint POST, lesson accessibility and user feedback; refrain from claiming a broken assessment absent reproduced failure. |
| B-010 — Growth operator/recovery division | 39 paused, four completed; 14 starts over seven days all paused. Daily worker explicitly records `OPERATOR_HANDOFF: sensing-only cron finished; recovery owns unfinished business stages`. | Verify the existing recovery worker/scheduler and external delivery receipts; do not build a duplicate worker or equate pause with an application exception. |

Sources: production Supabase read-only SQL (20 November 2026); official provider 2025 campaign `https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo25`, official 2026 campaign `https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo26`. These publicly readable pages establish a specific mismatched cycle, not blanket approval of every listing.

## 20 November 2026 — B-010 root cause established

Automations state shows Providia Completion Recovery (6aeaffd85e608191a4d4f9155c9e251e) DISABLED since 14 November 2026. Its last result records unattended Supabase SQL authorization failure and self-pause. Daily Providia Growth Engine (6ae8b74ed1608191a407feac243716bf) remains enabled and hands uncompleted stages to the disabled worker. This is a confirmed missing recovery-executor issue, not proof the daily sensing job is broken.

Decision: no substitute automation and no blind reactivation. Verify unattended SQL read/write access within the recovery task environment and then re-enable the existing task only after that gate. Production five-lane acceptance still requires real sources, receipts and ledgers. GitHub Actions allowance and the Supabase unattended authorization blocker are independent.

## 20 November 2026 — B-011 manual source quarantine

Provider-owned 100x Impact published timeline states the 2026/27 cohort application window closed 10 November 2025, whereas live collector slug 100x-impact-150000-funding-opportunity-for-high-impact-ventures-2026-2027-cycle claims 30 November 2026. A precisely keyed runtime quarantine was staged; it preserves stored records and saved user work. Official NNPC–SNEPCo 2025 cycle mismatch remains a separate high-confidence defect. The ten-record evidence queue is docs/providia-3/OPPORTUNITY_REVERIFICATION_QUEUE.md. Editorial cleanup and authenticated UI acceptance are still required before deployment.

## 20 November 2026 — additional code review closure / release blockers

| Finding | Source implementation | Status |
|---|---|---|
| Unconfirmed active/urgent inflation | Pure summary excludes unconfirmed/closed/warning and preserves review counts; unit specs added | IMPLEMENTED_UNVERIFIED |
| Expired submit next-action path | ApplicationOS suppresses final approval/submission, ApplicationDetail disables portal/submit confirmation, saved work remains | IMPLEMENTED_UNVERIFIED |
| Hardcoded source safeguards | Staged 0138 audited quarantine, private case/event history, editor UI and service role API; two initial cases conditionally seeded | IMPLEMENTED_UNVERIFIED; migration NOT applied |
| MCP shorthand lacks trust | Legacy keys preserved; sourceStatus, trust, warning and check timestamp added across search/fetch/eligibility | IMPLEMENTED_UNVERIFIED |

**B-012:** Node 22 isolated container has git/npm but cannot resolve `github.com`; private repo not transferable via connected GitHub file tools as an authenticated full checkout. Exact-head tests and disposable local PG rehearsal unavailable; use scripted, authorized full checkout. This is separate from the owner-confirmed GitHub Actions included allowance (100%), and cannot be resolved by rerunning Actions.

**B-013:** Quarantine migration and admin controls require independent authorization testing, SQL replay, two reviewer actors and source record regression before any production application. Database read-only schema check confirms current `collected_opportunities.status` only accepts `live/expired/rejected`, so direct unreviewed status updates would currently fail. No table or status changes executed against Supabase.
