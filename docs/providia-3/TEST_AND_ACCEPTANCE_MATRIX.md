# Test and acceptance matrix

## Production baseline

Production head `74fa000`: npm install PASS; TypeScript PASS; lint PASS; build PASS; production start PASS; Playwright FAIL (57). Landing/public-route smoke passed. Authenticated production, provider payments, real MCP clients, and production migration replay were not executed in this audit.

## PR #34 progression

| Run | Head slice | Expected | Unexpected | Flaky | Skipped | Result |
|---|---|---:|---:|---:|---:|---|
| `44309386080` | initial reconciliation | 2,957 | 20 | 0 | 48 | FAIL |
| `44471576864` | first acceptance repair | 2,974 | 7 | 1 | 43 | FAIL |
| `44476644287` | second acceptance repair | 2,980 | 2 | 0 | 43 | FAIL |

The final two failures were false negatives in the partner migration harness: valid `REVOKE EXECUTE` ACL syntax and compact/explicit safe PostgreSQL `search_path` syntax. The assertions now accept only semantically safe forms and grouped service-role grants.

## Current exact-head scope

- TypeScript, lint, production build, production startup.
- Unit, desktop, and mobile Chromium projects.
- Readiness value/text/ARIA bounded at 100.
- Dedicated Application Passport route; Opportunity Passport preserved.
- Five-tab navigation and contextual-route active state.
- Onboarding intent selection.
- Learn reader order and fixtures.
- Accessibility contrast, target size, reduced motion, and persistent-network settling.
- Discovery breadcrumb structured data.
- Partner migration ACL, allowlist, RLS, and `SECURITY DEFINER` search-path constraints.
- Official-page structured metadata extraction: allowlisted meta fields and bounded JSON-LD; malformed/arbitrary scripts excluded.

Current head must complete CI before it is accepted. Real authenticated production journeys, live Paystack purchase/refund flows, production migration application, ChatGPT/Claude MCP clients, and commercial outcomes remain separate commissioning gates.

## 19 Nov 2026 live-catalogue continuity and release status

- New source integration: `/app/applications`, `/app/applications/[id]` and `/app/applications/[id]/statement` pass `getRuntimeOpportunities()` to components; `oppFor()` now resolves runtime before legacy bundled editorial.
- New unit regression: `tests/unit/workspace-runtime-resolution.spec.ts` covers live-only IDs, updated official sources when IDs overlap, editorial fallback, and missing-record truthfulness. **Committed only, execution not verified.**
- Missing applications no longer return a fabricated `https://example.org/apply` fallback and disable/guard portal controls.
- Follow-on migration safety correction: explicit protected trigger function set; valid `search_path=public,pg_temp` accepted; mobile currency selects only after hydration.
- CI runs after changes currently fail in a few seconds, with no reported test steps (example `44593958837`). No verified recent typecheck, lint, build, Playwright or accessibility result. Do not mark TESTED. First investigate Actions runner startup, then rerun on the exact integration commit.
- Current production Vercel SHA `045aab2` is *not* the M00 branch; READY/aliased only, not a 3.0 E2E pass.

## 20 November 2026 — independent attempt and honest acceptance ledger

| Verification item | Verified environment/source | Actual result |
|---|---|---|
| Existing work and production reconciliation | GitHub PR 34, merge commit `e249eb1` with production parent `14b7d43` | PASS: production PRs #36–#38 preserved in M00 ancestry |
| Actions quota evidence | Owner's billing-screen confirmation and GitHub zero-step jobs | BLOCKED: full included Actions allowance consumed; no steps |
| Node runtime | Isolated container, `node --version` | AVAILABLE: v22.16.0 |
| Private repository checkout | Isolated container, `GIT_TERMINAL_PROMPT=0 git ls-remote https://github.com/VictorCyberDev/Providia-.git HEAD` | FAILED: DNS cannot resolve github.com |
| Dependencies / TypeScript / lint | Full exact-head source unavailable | NOT RUN |
| Production build/start | Full exact-head source unavailable | NOT RUN |
| Global identity and university authorization | Existing workflow checks retained, unexecuted | NOT RUN |
| New unit tests (withdrawn/recovered/expired/source trust/MCP) | Definitions committed for future Playwright unit project | NOT RUN |
| SQL/migration contract and security tests | Full DB-specific harness unavailable | NOT RUN |
| New synthetic desktop/mobile browser fixture | Tests authored, server unavailable | NOT RUN |
| Authenticated live-only Explore → Save → Applications → Detail → Statement | No authorized live account/test session | NOT RUN |
| Accessibility and performance device QA | No running exact-head server | NOT RUN |
| Vercel preview | Not accepted as a substitute for complete suite | NOT USED |
| Production merge, deployment or migration | Release remains NO-GO | NOT DONE |

**Interpretation:** Passing string/source patch checks and GitHub blob creation verify code staging, not runtime correctness. No Actions rerun, paid infrastructure or unsupported release acceptance. Do not infer the old 2980+ test count remains valid at the new head.

## 20 November 2026 — source integrity and production diagnostics

- Source truth regression newly staged: `tests/unit/runtime-collector-trust.spec.ts` checks an official 2025 campaign cannot masquerade as a 2026 listing and that a recently refreshed record timestamp cannot launder an old explicit check; `src/lib/collector/pipeline.ts` writes `unconfirmed` rather than unearned official confirmation. **Tests NOT RUN** without exact-head checkout.
- Production truth rechecked read-only: 115 live records; 44 stale by >21 days; 0 explicit confirmed `officialSource`; 16 Learn enrollments, zero passed checkpoints/completions; 39 paused growth runs. SQL queries succeeded but do **not** validate source-code behaviour in a running app.
- Public independent evidence: `https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo25` says applications ended August 29, 2025 while the separate 2026 path is `.../NNPCLTDSNEPCo26`. Mismatch is source-researched; staged gating needs isolated unit, browser and production commissioning before acceptance.
- Next exact-head acceptance requires Node 22 full checkout; read-only source truth alone is not acceptance. No merge/deploy, no Actions spending or rerun.

## 20 November 2026 — code-review corrective patch validation

| Gate | Evidence written | Execution result |
|---|---|---|
| Trust-aligned Funding Command Center counters | `tests/unit/funding-summary.spec.ts` | NOT RUN on exact head |
| Expired submission UI + retained local work | `tests/m00-expired-submission.spec.ts`, `tests/m00-saved-unavailable.spec.ts` | NOT RUN on exact head |
| Quarantine status check, RLS, RPC ACL, immutable journal, idempotency, two-person clearance | `0138_collector_editorial_quarantine.sql`, `tests/sql/collector-quarantine.sql`, `tests/unit/collector-quarantine-contract.spec.ts` | SQL MIGRATION NOT APPLIED; TESTS NOT RUN |
| Confirmed admin-only UI and RPC code | `src/app/api/admin/collector-quarantine/route.ts`, `tests/unit/collector-quarantine-admin.spec.ts` | NOT RUN |
| MCP legacy+2026 client search metadata | `tests/unit/mcp.spec.ts` (2025-03-26 and 2026-07-28) | NOT RUN; actual ChatGPT/Claude client verification missing |
| Node 22 full independent acceptance | `scripts/validate-m00-independent.sh` with optional local PG rehearsal | HARNESS CREATED; NOT RUN because full authorized checkout unavailable |
| Authenticated Supabase Learn and Applications | Real user test and evidence | NOT RUN, test credentials/session not available |
| GitHub-hosted Actions | 100% included allowance owner-confirmed | BLOCKED; no rerun requested or executed |
| M00 merge/production deploy | Exact-head acceptance required | NO-GO; NOT DONE |

No success conclusion can be drawn from staged tests, code scans, Vercel READY or scheduled task completion. Exact-head attestation is still mandatory before merge.
