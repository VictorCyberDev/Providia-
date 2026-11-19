# Blockers and decisions

Decisions: freeze acceptance while CI is red; separate both Passport products; treat readiness as 0–100 and divide only for `FillBar`; rebase/validate PR #32; do not merge draft Growth/Ambassador work based on volume; add branch protection and required CI.

External dependencies: authorized production account; Paystack sandbox/provider proof; email sender/webhooks; owner-approved ambassador resources/commission policy; real Paths customers; ChatGPT/Claude connections/reviews; legal/privacy/security review for institutions. Continue all independent engineering and research.

## Current blockers (19 November 2026)

| ID | Blocking condition | Evidence | Independent work / next gate |
|---|---|---|---|
| B-001 | Exact-head CI cannot be authenticated as running tests | New Actions runs including 44593958837 show failure with zero executed steps and no logs; older runner completed ~2984 tests | Inspect GitHub runner/account billing/CI before rerun; maintain draft PR |
| B-002 | Live application continuation is only code-implemented | Fixed on PR #34; no real authenticated runtime-only opportunity saved-to-submission browser acceptance | Test with authorized account and real catalogue ID; do not deploy on source-only proof |
| B-003 | Opportunity freshness and verification | 41/117 live collector records >21 days since recorded verification; none explicitly confirmed source in metadata | Editorial provenance audit, re-verification queue and safe user copy |
| B-004 | Learning activation unknown | 16 enrollment rows, one lesson complete, zero assessment or course completion | Test new-user Learn journey and instrument drop-offs; user research and syllabus QA |
| B-005 | No verified paid Paths product purchases | Only the existing Plus payments table has one success record | Full order/entitlement/refund architecture and authorized gateway commissioning |
| B-006 | Search Console ownership unconfirmed | Connected GSC request was not successful; PR #37 deployed does not prove indexation | Verify property authorization, inspect sitemap/indexing/impressions using provider |
