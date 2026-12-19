# Providia 3.0 — M00 Execution Baseline
Date: 2026-12-15 (UTC)
Repository: https://github.com/VictorCyberDev/Providia-
Production domain: https://providia.app
Supabase project: lspjcibznfeqvwoqpquz

Status: **IN PROGRESS — RELEASE NO-GO**
This record captures live connector evidence collected on 2026-12-15. It is not a declaration that M00 or Providia 3.0 is accepted.

## 1. Verified repository and production truth

- Repository exists and is writable by the connected GitHub identity.
- Default branch: `claude/modest-pascal-y5o1bu`.
- Default-branch production baseline SHA: `abfd04908cbb0bb26f54f30a75e99648efdb21ee` (also the latest Render deployment observed).
- Render service: `srv-dc715q2fngtc73af3ulg`, service name `Providia-`.
- Render service tracks the default branch and has auto-deploy on commit enabled.
- Render plan is Free, region Oregon; build command `npm install && npm run build`; start command `npm run start`; no health-check path configured.
- Render event history returned a server failure on 2026-12-08 with `nonZeroExit: 134`, followed by `server_available`. The event does not establish OOM as the cause.
- Vercel must not be treated as production based on project existence alone.

**Release implication:** any merge to the default branch can trigger a production deployment. All work in this execution branch is isolated from production.

## 2. Open pull requests reconciled

| PR | Current state | Exact head | M00 decision |
|---|---|---|---|
| #42 Tracks A–D integration | Open, draft, explicit NO-GO | `f793aa318b87a78baff1d45df437eae46286e5ed` | Preserve. Large integration is not release-accepted; full exact-head, migration, browser, authenticated journey and rollback evidence is missing. |
| #50 Next.js security update | Open, draft | `b9f9a773a45bd3aac64df92b17d5d2577f6169bb` | Preserve. Validate as an independent security patch against current default before integration. |
| #51 opportunity application lifecycle | Open, not draft | `89d2157b24cd2022a82562945db3a899dcfcf75b` | Do not merge yet. CI has 100 failing tests; DB acceptance job passed. Production DB was modified directly and migration history needs reconciliation. |
| #43–#49 | Open drafts | Re-fetch each exact head before any integration | Preserve pending dependency and overlap review; do not stack or merge based on old notes. |

PR #51 CI run `49335782958`:
- `npm ci`: passed.
- Global identity directory integrity: passed.
- University letterhead integrity/authorization gate: passed.
- Typecheck: passed.
- Lint: passed.
- Build: passed.
- Playwright: **failed** — 2,931 passed, 100 failed, 59 skipped.
- Database acceptance run `49335777405`: passed its M3 database acceptance job; this is not proof that PR #51's own SQL migration is represented in migration history or safe to merge.

Observed failure examples include stale assumptions in `tests/unit/growth-safety.spec.ts` about the existing cron route, a growth-worker malformed-model-output expectation, and Twin Home navigation selectors/timeouts. Do not weaken or delete tests to obtain a green run. Classify each failure as a real product regression, stale test contract, fixture/environment issue, or flaky test; fix the underlying cause and rerun the exact head.

## 3. Supabase state and migration reconciliation

- Supabase project status: `ACTIVE_HEALTHY`.
- PostgreSQL: 17.6.1.155, region eu-west-1.
- Latest listed migration versions include `20261215001608 student_funding_application_windows` and `20261215001538 student_funding_research_staging`.
- The migration history query did **not** show PR #51's `0138_opportunity_application_lifecycle` migration or a corresponding version. The database contains the function and policy changes described by that migration. This is a migration-ledger drift that must be resolved without reapplying or duplicating the live DDL.
- `private.expire_collected_opportunities(date)` exists as SECURITY DEFINER with fixed search_path `pg_catalog, public, private`; anon and authenticated do not have EXECUTE.
- pg_cron job `providia-expire-opportunities` exists, is active, and runs at `5 0 * * *`.
- Public SELECT policy on `public.collected_opportunities` currently allows statuses `live` and `expired`; queued/rejected rows are not included by that policy.
- Current `collected_opportunities` counts: 159 live, 167 expired, 1 rejected (327 total).
- Current `opportunity_cycles` count returned: 328. These are separate tables/counts and must not be conflated.

**Required next action:** reconcile the SQL file, applied database state and Supabase migration ledger. First inspect migration history, all existing 0138/0139/0140/0141 files and the live function/policy/job definitions. Do not blindly apply PR #51's migration or insert a synthetic migration record without proving the exact DDL and deployment history.

## 4. Security baseline — incomplete audit

A read-only catalog query enumerated SECURITY DEFINER functions. At least the following application-facing functions currently report authenticated EXECUTE privilege: `my_letterhead_quota`, `my_plan`, `my_referral_progress`, `request_account_deletion`, and `request_letterhead`. The list is not yet a semantic security review.

Next:
1. Export all SECURITY DEFINER function signatures, owners, ACLs, search_path settings and full definitions.
2. Review each callable function for caller identity, ownership checks, role checks, dynamic SQL, search-path safety and side effects.
3. Audit every public/private table's RLS state, grants, policies, views, RPC exposure and storage access.
4. Verify leaked-password protection, auth settings, secrets, dependencies, backup/restore and deletion flows.
5. Produce a table-by-table risk register with severity, evidence, remediation and regression tests.

No permission changes were made during this baseline.

## 5. Immediate M00 blockers

| ID | Blocker | Severity | Next exact action | Status |
|---|---|---|---|---|
| M00-01 | PR #51 has 100 failing Playwright tests | Critical release blocker | Retrieve full failure artifacts; classify all 100; fix root causes; rerun exact head | BLOCKED |
| M00-02 | PR #51 SQL applied in DB but absent from listed migration history | Critical release blocker | Reconcile applied schema, migration file and migration ledger safely | BLOCKED |
| M00-03 | PR #42 large integration has no full exact-head acceptance | Critical release blocker | Re-fetch PR tree, dependencies, changed files and all workflow runs; build a conflict-aware integration map | NOT_STARTED |
| M00-04 | PR #50 security patch not validated on exact current integration head | High | Re-run dependency audit and exact-head CI; compare behavior and lockfile | NOT_STARTED |
| M00-05 | Render Free service has no health-check path and auto-deploys default branch | High | Define a non-sensitive health endpoint and release/rollback procedure; validate resource limitations | IN_PROGRESS |
| M00-06 | Catalogue timeout and stale date findings require fresh reproduction | High | Inspect runtime loader, cache behavior, server logs and live HTML; measure p95/error/freshness | NOT_STARTED |
| M00-07 | SECURITY DEFINER, RLS and grants audit incomplete | Critical | Complete function-by-function and table-by-table review | IN_PROGRESS |
| M00-08 | Real authenticated signup, learning, application, payment and recovery journeys not yet independently proven | Critical | Build a safe staging test matrix using test accounts and payment sandbox only | NOT_STARTED |

## 6. Current milestone register (initial evidence-based status)

| Milestone | Status | Evidence / remaining acceptance |
|---|---|---|
| M00 Production truth, trust and release gate | IN_PROGRESS | Production SHA, Render service, open PRs, DB state and CI failure captured; migration drift, security review and rollback rehearsal remain. |
| M01 Customer jobs and demand | NOT_STARTED | No new interviews or current first-party cohort analysis completed in this execution. |
| M02 Brand constitution | NOT_STARTED | P/star and green remain governing constraints; three directions still require founder selection. |
| M03 Production design system | NOT_STARTED | Existing design implementation must be audited and visually tested; database acceptance job is not design acceptance. |
| M04 Signup, country and adaptive first value | IN_PROGRESS | PR #42 contains source-only work; migrations and real email/Google/legacy/guardian journeys remain unaccepted. |
| M05 Complete experience redesign | NOT_STARTED | Requires route inventory, selected direction, implementation and screenshot/task evidence. |
| M06 Learn 3.0 and 100 short courses | IN_PROGRESS | PR #42 documents one draft course and zero newly accepted/published short courses; full learner journey remains unverified. |
| M07 Momentum and evidence | NOT_STARTED | Must verify real learner evidence, ownership, resume and export journeys. |
| M08 Paths pilot | NOT_STARTED | Three original products require complete deliverables, buyer validation and checkout/fulfilment/refund tests. |
| M09 Learning/digital commerce | NOT_STARTED | Paystack sandbox, idempotency, receipts, fulfilment and refund reconciliation remain. |
| M10 Plus, bundles and pricing | NOT_STARTED | Current paid entitlements and unit economics need fresh verification. |
| M11 Opportunity quality and global search | IN_PROGRESS | PR #51 improves expiry/application status but is not CI-accepted; source freshness, search quality and global coverage remain. |
| M12 Distribution and lifecycle OS | IN_PROGRESS | Existing systems must be recovered and tested; no duplicate worker or unauthorised outreach. |
| M13 AI and MCP distribution | NOT_STARTED | Real client interoperability and permission/provenance tests remain. |
| M14 Institutions, experts and sponsored outcomes | NOT_STARTED | Directory data is not partnership evidence; secure pilot and external acceptance remain. |
| M15 Growth science and commissioning | NOT_STARTED | Define reliable meaningful-progress, retention, paid conversion and contribution-margin metrics from first-party evidence. |

## 7. Execution rules from this checkpoint

- Do not merge #42, #50 or #51 solely because a subset of checks passes.
- Do not deploy changes from this branch.
- Do not alter production permissions, secrets, payment settings, auth flags or user data without a reviewed migration and rollback.
- Do not create another Growth OS or Completion Recovery worker.
- Do not call synthetic/demo tests real user acceptance.
- Do not treat the 100-course titles as completed courses.
- Do not treat the 350-university directory as signed institutional partnerships.
- Continue independent workstreams while critical blockers are investigated.
- Update this ledger with exact commit, run, test, deployment and production evidence at each checkpoint.

## 8. Next execution order

1. Resolve PR #51's 100 Playwright failures and determine which failures are regressions versus stale test contracts.
2. Reconcile PR #51's directly applied database changes with the Supabase migration ledger.
3. Audit PR #50's security update and integrate only after exact-head validation.
4. Reconcile PR #42 and all stacked PRs against the current production base; preserve valuable work and migration ordering.
5. Reproduce and fix catalogue latency/freshness issues.
6. Complete security and authenticated journey acceptance.
7. Proceed through M00–M15 with one requirement-level execution register and explicit acceptance evidence.

Last updated: 2026-12-15 UTC. This file is a checkpoint record, not a claim of completion.


## 9. M00 evidence update — 2026-12-15 follow-up

### CI comparison and test-debt classification

- PR #51 exact head remains `89d2157b24cd2022a82562945db3a899dcfcf75b`; CI run `49335782958` remains failed.
- PR #50 exact head `b9f9a773a45bd3aac64df92b17d5d2577f6169bb` also failed CI in run `47340059724`, with 93 failed, 2,949 passed and 46 skipped. This establishes that substantial CI debt predates PR #51.
- PR #51 reported 100 failed, 2,931 passed and 59 skipped. The increase cannot yet be attributed to PR #51: retries inflate log-line counts, and the two test reports have not yet been normalized into unique test IDs and compared.
- The PR #50 failure summary explicitly includes:
  - `tests/unit/growth-safety.spec.ts`: test expects the legacy cron route to remain untouched, while the current route source contains a Growth OS lifecycle delivery integration. The test contract and intended architecture must be reconciled.
  - `tests/unit/growth-worker.spec.ts`: malformed model output / ungrounded prospect expectation mismatch.
  - navigation / Twin Home selectors and active-state checks.
  - slow or failing browser checks around /partners/ambassador, learning pages, flows and SEO guide journeys.
- PR #51 adds a concrete failing SEO test for the closing-soon canonical page and deadline calendar. Inspect the changed page/sitemap/calendar behavior before deciding whether this is a regression.
- Do not report a precise shared-failure count until the two reports are parsed into stable unique IDs and deduplicated.

### Catalogue failure path — source-confirmed

The current `src/data/runtime.ts` implementation:
- requests `collected_opportunities?select=record&status=eq.live&limit=2000`;
- uses `cache: "no-store"`;
- waits up to 20 seconds;
- catches any error, logs `Runtime opportunity catalogue failed; serving editorial catalogue only`, and returns an empty runtime list;
- merges only the editorial catalogue with the runtime response after the fetch.

This confirms the observed timeout fallback mechanism. There is no last-known-good runtime cache in this loader. A production-safe fix must preserve explicit freshness/verification labels, avoid serving expired rows as active, bound payload and latency, and test cold-start and timeout behavior. Do not silently turn stale data into verified data.

### Security advisor count clarification

A live catalog query returned 112 relations with RLS enabled and no policies, and 77 with RLS enabled and at least one policy, across public/private/legacy schemas. The Supabase advisor's 112 findings include legacy and private checkpoint tables. This is not evidence that all 112 are publicly readable: access depends on schema exposure, grants, role membership, views and RPC reach. Classify each relation before changing grants or policies.

### Opportunity expiry implementation — source and DB match

- PR #51 migration source and live `private.expire_collected_opportunities(date)` definition match in the inspected body: updates only `status='live'` rows with non-null `deadline < p_today`, returns row count, SECURITY DEFINER, fixed `search_path = pg_catalog, public, private`.
- Live cron job `providia-expire-opportunities` is active with schedule `5 0 * * *`.
- Live policy `public reads live and expired collected listings` grants SELECT for `public` only where status is live or expired.
- The migration ledger still has no matching migration entry. This remains a real migration provenance/ledger gap; the live DDL should not be reapplied. The migration's exact intended timestamp/order and Supabase CLI repair procedure still need verification.

### Updated M00 decisions

| ID | Current evidence | Decision |
|---|---|---|
| M00-01 CI | Existing 93-failure baseline predates PR #51; PR #51 reports 100 failures. Exact normalized delta and all roots remain outstanding. | BLOCKED |
| M00-02 Migration drift | Live function, policy and cron exist and match inspected migration SQL; migration history entry is absent. | BLOCKED — reconcile ledger without replaying DDL |
| M00-06 Catalogue reliability | Loader's no-cache, 20-second fetch and empty-list fallback are confirmed in source. | BLOCKED — implement and test last-known-good / bounded query design |
| M00-07 Security | 112 RLS/no-policy relations; SECURITY DEFINER inventory includes client-executable functions requiring semantic review. | BLOCKED — classify grants and definitions before changes |
| M00-08 Production deployment | Render auto-deploys commits to default branch, Free service, no health check path. | BLOCKED — no merge/deploy until release and rollback gates pass |

No production database mutation, migration replay, permission change, deployment or merge was performed in this follow-up.


## 10. M00 implementation and security evidence — 2026-12-15

### Catalogue reliability implementation

Branch `execution/providia3-m00-baseline-20261215` now contains:
- A bounded 500-row query ordered by deadline, instead of requesting up to 2,000 rows.
- An 8-second origin timeout instead of 20 seconds.
- Next.js data revalidation at 180 seconds.
- A five-minute process-local last-known-good raw-row snapshot for warm instances; records are normalized again on fallback so source verification age is not frozen.
- A new Playwright unit test covering the query bound, deadline ordering, revalidation setting, and fallback after a failed refresh.

This is an implementation candidate, not yet release-accepted. The current CI run is still the acceptance gate.

### CI baseline lint repair

The M00 branch also escapes JSX apostrophes in seven affected page/component files. The first CI attempt found three TypeScript errors in the new test's closure-captured request URL; the test now captures URLs in an array to satisfy TypeScript control-flow analysis. Subsequent CI is running; do not mark lint/typecheck/build/e2e accepted until the latest head's complete run is green.

### Security finding: SECURITY DEFINER temporary-schema shadowing

A controlled transaction reproduced a concrete flaw:
1. Set the transaction role to `authenticated` and set a synthetic JWT subject.
2. Create a temporary `ai_usage` table in the caller's session.
3. Invoke `public.ai_take(40)`.
4. The function returned success and wrote to the caller's temporary table because its configured search path was only `public`; PostgreSQL implicitly searches `pg_temp` first for relations unless it is explicitly placed last.

The transaction was rolled back. No production records were changed. The same unqualified-table pattern exists in several other authenticated SECURITY DEFINER RPCs (including AI usage/feature/letter quota and account/letterhead functions), so the remediation must cover the full affected function inventory, not only `ai_take`.

A migration candidate was created in stacked PR #53:
- PR #53: `https://github.com/VictorCyberDev/Providia-/pull/53`
- Base: PR #51 branch `fix/opportunity-application-status-20261214`
- File: `supabase/migrations/0139_security_definer_temp_path_hardening.sql`
- Strategy: preserve each function's existing schema order, place `pg_catalog` first and `pg_temp` last for every SECURITY DEFINER function in `public` and `private` whose path does not already explicitly end with `pg_temp`; validate the postcondition in the migration.
- The migration was rehearsed inside a transaction and rolled back. A separate transaction verified that an authenticated `ai_take` call after the hardened path uses the protected public table instead of the caller's temporary table; that transaction was also rolled back.
- PR #53 is draft and stacked after PR #51. No production DDL has been applied.

### RLS advisor clarification

The 112 `rls_enabled_no_policy` advisor findings are not 112 public data leaks:
- The six legacy tables and private checkpoint/settings tables are in schemas where anon/authenticated have no USAGE privilege.
- Public-schema relations in this finding have RLS enabled and no policies; anon/authenticated cannot bypass RLS. Several also have no SELECT grant.
- Some public relations retain SELECT grants but have no policies, which still denies rows under RLS.
- The 112 count is an informational hardening inventory, not an exposure count. Continue reviewing table/view grants, schema exposure, policies, and SECURITY DEFINER paths individually.

### Current PR dependency map

- PR #51 remains the opportunity lifecycle candidate and is not merge-ready until its exact-head CI suite is green.
- PR #53 is intentionally stacked on PR #51 because its migration sequence follows the opportunity lifecycle migration. Do not merge it independently or reorder the migration dependency.
- PR #52 remains the M00 baseline/runtime-reliability candidate against the production default branch.
- No production deployment, merge, or database migration was performed in this update.


### Security migration rehearsal — additional verification

- The exact PR #53 migration was executed in a production transaction and rolled back.
- Its internal postcondition passed; a separate count using the literal suffix check returned **0** public/private SECURITY DEFINER functions without an explicit `pg_temp`-last search path during the rehearsal.
- A follow-up authenticated call to `public.ai_take` under the hardened search path returned success through the protected table, while the caller's temporary shadow table was not used. The test transaction was rolled back.
- This is strong migration rehearsal evidence, not a production-applied fix. The live project remains vulnerable until PR #53 is accepted and the migration is applied.

### Runtime incident corroboration

Render's current application logs show the latest confirmed catalogue-origin timeout at `2026-12-14T08:38:38Z`, with the same 20-second timeout fallback message found in source. No additional error entries were returned for the queried window. This supports the bounded timeout/cache remediation, but production behavior must be rechecked after deployment.


## 11. M00 implementation and fresh evidence — 2026-12-19

### Catalogue reliability implementation — source verified

A fresh complete changed-file inventory for PR #52 confirms that the branch contains ten changed files, including:
- `src/data/runtime.ts`
- `tests/unit/runtime-catalogue-cache.spec.ts`
- Opportunity and recommendation-letter pages/components
- This execution ledger

The runtime implementation is present on the branch and includes:
- 500-row bound, ordered by `deadline.asc.nullslast`.
- 8-second origin timeout.
- Next.js data revalidation at 180 seconds.
- A five-minute process-local last-known-good raw-row snapshot.
- Re-normalization on fallback so deadlines and verification freshness are recalculated.
- Response-shape validation before caching rows.

The regression test verifies the request bound, ordering, revalidation, and warm-instance fallback after a failed refresh. A transient editing mistake introduced duplicate snapshot declarations; it was removed in commit `71710f6a4d5d7cfcac0443bcaf5c5c3158ce59fa`. The resulting exact head is under a new CI run; do not accept the implementation until that run completes successfully.

### CI evidence

- Earlier PR #52 run `49437082617`, job `152176887107`: install, integrity, typecheck, lint and build passed; Playwright failed with 100 failed, 2,945 passed, 46 skipped.
- The failures include missing Twin Home test hooks/navigation state, closing-soon scholarship table expectations, and SEO signup CTA click timeouts. Since these appeared on the default-branch-based M00 branch, they are baseline acceptance failures, not attributable to the catalogue patch alone.
- Latest push run for commit `71710f6a4d5d7cfcac0443bcaf5c5c3158ce59fa`: `50554549496`, queued/in progress at the time of this update. Exact-head CI remains pending.

### Security migration scope check

Read-only production catalog query on 2026-12-19:
- 215 SECURITY DEFINER functions exist in `public` and `private`.
- 0 have no explicit per-function search_path.
- 102 do not have `pg_temp` explicitly last; 113 already have it last.
- 0 have pg_temp present in a non-final position.

PR #53's loop selects functions without pg_temp in their configured path and places pg_catalog first and pg_temp last; its validation checks the postcondition. The migration remains a draft stacked on PR #51, has not been applied to production, and requires exact-head CI plus a complete semantic review of function identity/authorization and schema dependencies. The 13 advisor findings must be classified by intended client use and authorization contract, not blanket-revoked.

### Updated M00 decisions

| ID | Fresh evidence | Decision |
|---|---|---|
| M00-01 CI | Baseline PR #52 run passes install, integrity, typecheck, lint and build but fails 100 Playwright tests; latest commit run is pending. | BLOCKED — repair baseline acceptance failures and rerun |
| M00-02 Migration drift | Migration history still omits the live opportunity-expiry migration. | BLOCKED — provenance and ledger repair workflow required |
| M00-06 Catalogue | Bounded query, shorter timeout, 180-second revalidation, five-minute last-good cache and regression test are present on PR #52. | IMPLEMENTED IN BRANCH — awaiting exact-head CI and production-like verification |
| M00-07 Security | 215 SECURITY DEFINER functions; 102 without pg_temp-last; PR #53 is a candidate, not production remediation. | BLOCKED — validate migration and review function authorization |
| M00-08 Release | No production deployment or database migration performed. | BLOCKED — retain release NO-GO |

No production writes, DDL, privilege changes, merges or deployments were performed in this checkpoint.
