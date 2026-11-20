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
