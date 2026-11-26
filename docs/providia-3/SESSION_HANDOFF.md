# Session handoff

Branch: `providia-3/m00-truth-and-critical-fixes-20261118`  
PR: #34 (draft; mergeable after bridge-contract reconciliation; not deployed)

## Implemented

- Fixed the double-multiplied readiness defect and bounded visible/ARIA progress.
- Added the distinct private `/app/application-passport` route while preserving Opportunity Passport.
- Reconciled navigation, onboarding, Learn reader, accessibility, discovery schema, and partner migration contracts.
- Added the Learn fixture to CI.
- Reconciled PR #30–#34 truth: #33 is merged; #30/#31/#32 are stale/non-mergeable review sources.
- Selectively integrated PR #32's official-page structured metadata recovery with four unit tests; arbitrary scripts and malformed JSON-LD remain excluded.
- Maintained all required `docs/providia-3/` control records.

## Validation evidence

- Production baseline: 57 failures.
- PR #34 progression: 20 failures → 7 failures → 2 migration-harness false negatives.
- The final two assertions were corrected to validate actual PostgreSQL ACL and safe explicit search-path semantics.
- Current exact-head CI must be read before any merge or release. Do not reuse an older run as acceptance evidence.

## Immediate next actions

1. Require exact-head CI success.
2. If red, download the Playwright artifact and repair only evidence-backed failures.
3. Complete authenticated/data/payment/MCP commissioning with authorized credentials and real clients.
4. Keep PR #30/#31 migrations isolated until reconciled against current migration history.
5. Do not deploy or merge merely because repository CI is green; M00 production acceptance and M08–M15 commercial/external evidence remain separate gates.

## Truth boundary

The M00 engineering baseline is materially improved but the full M00–M15 company programme is not complete. Paid-pilot purchases, customer interviews, retention cohorts, institutional agreements, real MCP-client interoperability, webmaster ownership, and production releases require genuine external execution and must never be fabricated.

## Verified continuation checkpoint — 19 Nov 2026

- Production default branch is `claude/modest-pascal-y5o1bu`; production Vercel READY `dpl_FmEMXFHCigUEtfh9gEc8YFeVyZTf`, SHA `045aab241b21feb3f1ec5d6e43f6a6f78594ed7d` (incorporates PR #36 and PR #37).
- Current M00 branch predecessor commit before this documentation update: `c9858734a4aa9a800726482d55e90dc260c36364`. **Always fetch latest branch head rather than reusing this predecessor.**
- New committed changes: `7fff8a1` SQL safety tests; `997f6d8` hydration-safe currency selection; `7fb4413` mobile currency test; runtime catalogue through funding command, application OS, application detail and statement; unit regression `tests/unit/workspace-runtime-resolution.spec.ts`; unknown provider URL suppression; `c985873` conflict reconciliation in Learn bridge-contract test.
- GitHub PR #34 was initially `dirty` against new production commits but changed to `mergeable=true` after `c985873`; do not merge without exact-head CI and product/security validation.
- Action run `44527110644` (older head) had 2984 passed, two migration contract failures and one flaky mobile currency switch. New branch push runs, including `44593958837`, report failure with no executable steps or downloadable logs. Classify these new runs as **CI infrastructure/execution unverified**, not a passing test nor a proven product regression. Inspect GitHub Actions job startup/billing/runners before repeating full CI.
- Supabase: 137 applied migrations; 260 auth users; 117 live collector rows; one successful NGN ₦5,500 payment record; 16 learning enrollments but zero course completions; 37 paused growth runs.
- Remaining blockers: authentic browser E2E with user authorization, production Learn persistence, paid Paths commerce, real gateway/refund reconciliation, source freshness, verified Search Console access, MCP real-client interoperability, completed customer interviews and institutional contracts. Keep all M00 changes staged. Next actions: diagnose no-step GitHub Actions runner, run exact-head typecheck/lint/build/unit+browser, verify stateful saved-application journey with a real runtime-only opportunity, then re-evaluate release gates. Do not claim M00 accepted or M01–M15 completed.

## 20 November 2026 — M00 independent execution and quota ceiling

**Source:** default branch `claude/modest-pascal-y5o1bu` at `14b7d43c2c167edb3bb89a62c34823472ab053d5`; Vercel production READY `dpl_HkVYaEnutsTL4S5T7EFo71tJ94XY` on `providia.app`. Draft PR #34 head before this staged patch `3ff9024546d68889b59a5c8cd66131b9c9d6cdeb`. M00 and production PRs #36–#38 already joined by the non-destructive two-parent merge `e249eb1b7c00144d49c91a1e6c83ca6983cebfdb`. Always fetch current SHA again before subsequent edits.

**GitHub Actions quota:** User explicitly confirmed 100% of included allowance consumed. GitHub runs 44655401621, 44655880090 and 44655873299 report failure with `steps: null` / no executable logs. Account billing API is unavailable to this repository connector; owner statement is the direct quota evidence. No Actions reruns or extra spending authorized. Existing CI workflow changed to run full required checks for production pushes and pull requests, rather than each branch push and PR separately. No critical tests intentionally removed.

**This source change set:** Actual UTC deadline checks in Funding Command Center and saved application model; preserve missing/withdrawn live-only saves and existing local application/statement work; suppress fabricated official portals; clear collector auto-confirmation inferred from URL count/age; disclose source status in public MCP; add fixture-based unit and desktop/mobile Playwright regressions for provenance and missing work. Existing brand logo, PR #36–#38 assets, local saved data and schema are retained. No production migration.

**Independent environment:** Node v22.16.0, npm, git and Python are installed. The environment cannot resolve `github.com`, has no separately authorized private repository checkout, and was not supplied a transferable repository archive. Therefore it cannot run `npm ci`, exact-head TypeScript, lint, build, migration SQL or Playwright on the full repository. GitHub connector source-path review and newly authored test definitions are not test execution. Do not call this a PASS.

**Real client testing:** The new E2E test uses a synthetic seeded localStorage persona and checks saved work after navigation; it is **not** real authenticated Supabase/account testing. No authorized real-account Explore → Save → Applications → Statement journey was run. MCP real clients and payment provider settlement were not independently verified.

**Release:** M00 remains IN_PROGRESS / NO-GO, PR #34 remains draft and unmerged. Production was not modified or redeployed. To clear M00, use an authenticated isolated checkout on a permitted computer/runner to run `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, Node/global-letterhead and SQL contract tests, `npx playwright test --project=unit --project=desktop --project=mobile-chromium`, plus authenticated live-record and payment-source proofs. Capture SHA, stdout/stderr, browser traces and test account authorization. A successful Vercel preview build alone does not clear the gate.

## 20 November 2026 — independent M01/M06/M11/M12 data investigation and source-risk hotfix

**Authoritative production data (read-only Supabase project `lspjcibznfeqvwoqpquz`):**
- 115 live collected opportunities, 44 with `lastVerified` over 21 days old, and 0/115 containing explicit `record.verification.officialSource.status='confirmed'`. These are production DB counts, not a judgment that all source pages are fraudulent.
- 16 Learn enrollments across nine course slugs, 19 learning sessions, **one lesson-progress row, passed=false, score 0.3333**, 0 formal assessment attempts and 0 course completions. Correct any prior statement that one lesson was completed: **zero passed lessons**. Each enrollment has a recorded last-lesson pointer. Learn analytics contains view/time events but these do not measure assessed completion.
- 39 paused Growth OS runs and four completed historically; 14 started in the past seven days, all 14 paused with zero completed. Paused `daily.*` error `OPERATOR_HANDOFF: sensing-only cron finished; recovery owns unfinished business stages` is an **intentional handoff signal**, not alone evidence of a broken scheduler. Whether the separate recovery worker performs the business stages remains unproven.
- Source-level mismatch: a live `2026-nnpcsnepco-national-university-scholarship-award` record pointed at the official provider's **ended 2025 scheme** `https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo25`, which explicitly says applications ended and lists August 29, 2025; a separate 2026-cycle record correctly points at `https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo26`. Verified through the provider public pages on 20 November 2026. A narrow source-code guard rejects mismatched provider scheme-year references from the runtime catalogue. Stored database records remain unchanged; locally saved user preparation is retained by the M00 missing-source state.
- Collector future-created records now explicitly carry source status `unconfirmed`, and no longer claim details were confirmed merely by extraction. Runtime trust requires explicit, recent source checks; a new `lastVerified` timestamp must not launder a stale source decision. Unit regressions staged but NOT EXECUTED.

**Status remains M00 IN_PROGRESS, PR #34 draft and unmerged, latest accepted product tests absent, production on `14b7d43` as last verified. No further Actions rerun or paid resources authorized.** The next operator must fetch latest PR head first, acquire secure exact-head checkout and execute the full suite, then perform real authenticated account E2E, private data/permissions review, source re-verification and production release check. Treat the 2025/2026 conflict as a confirmed content-source defect but **not** evidence all opportunities are invalid.

## 20 November 2026 — specific Growth OS automation root cause confirmed

Existing scheduled task Providia Completion Recovery, ID 6aeaffd85e608191a4d4f9155c9e251e, is disabled since 2026-11-14T04:58:52Z (last run 04:57:48Z). The recorded last result states that the connected Supabase SQL service required interactive approval unavailable to an unattended worker. It self-paused before obtaining the business date and shared recovery lease. Its environment selection is inherited and detailed executor configuration was not exposed. Do NOT blindly re-enable the task and assume authorization is restored.

The separate Providia Growth Engine daily task ID 6ae8b74ed1608191a407feac243716bf remains enabled, last run 20 November 2026 07:23 UTC. Production growth_runs contains sensing-only OPERATOR_HANDOFF markers handing business stages to Completion Recovery, which is disabled. This explains why scheduling can continue without completing the five business lanes; no evidence of completed external delivery exists.

Recovery commissioning: (1) restore authorized unattended Supabase connector access in the scheduled task execution environment, maintaining least privilege; (2) validate read-only business date and lease/ledger read there; (3) re-enable the original Completion Recovery only after access is proven; (4) honor existing lease, owner and idempotency contracts; (5) verify source publication, delivery receipts and business completion. No new automation or permission change was made here.

## 20 November 2026 — early-deadline opportunity source review

Ten stale live opportunities were matched against public provider-owned sources and recorded in docs/providia-3/OPPORTUNITY_REVERIFICATION_QUEUE.md. Two confirmed material errors: one 2026 NNPC-SNEPCo record points to closed 2025 campaign; one 100x Impact 2026/27 record advertises a deadline later than the official published 2025 close for that cohort. Other sources are mixed: some dates aligned; DPoA and MEXT need track/date reconciliation. Runtime code now quarantines the exact bad 100x source snapshot, in addition to the earlier provider-scheme-year check. **All changes are PR-only, not production.** No live data row, contact or payment record was altered. No official source has been automatically reclassified as confirmed.

## 20 November 2026 — M00 review continuation after 784422b

- Existing draft PR #34 preserved. Source patch for actionable Funding Command Center counts excludes submitted, closed, warning and source-unconfirmed listings from active/urgent; includes missing or unverified saved targets in the review count. Pure helper `src/lib/intel/funding-summary.ts` and four new test cases.
- Saved expired or missing application: `ApplicationOS.tsx` hides submission/final-review actions while retaining requirements, statement and local preparation. `ApplicationDetail.tsx` disables misleading new submission confirmation when closed or missing. New synthetic browser test covers a real expired editorial fixture.
- Staged durable collector quarantine (NOT APPLIED): migration `0138_collector_editorial_quarantine.sql`, status `quarantined`, service-role-only audited RPC, two-person fresh M3 strict verification release gate, immutable events, private cases and a public status guard. Initial 100x/NNPC records conditionally quarantined only on later approved migration application. Prior hardcoded guards remain an emergency fallback until migration acceptance.
- Admin endpoint `/api/admin/collector-quarantine` uses confirmed `adminOnly` and a server-only privileged RPC; admin `/admin/collector-quarantine` supplies explicit review forms and audit history. M00 SQL, unit, API-authority and browser regressions defined, **NOT EXECUTED**.
- MCP `search` preserves legacy `id/title/url` plus additive `trust/sourceStatus/lastVerified/verificationNote`. `fetch` text and `check_eligibility` surface source uncertainty; regression cases cover legacy and current MCP protocol headers. Real clients are still untested.
- Independent test harness `scripts/validate-m00-independent.sh` records expected commit, Node 22, npm ci, generator authorization, lint, typecheck, build, unit, desktop/mobile Playwright, plus explicit **local-scratch-only** SQL replay option. Does NOT use GitHub-hosted Actions or production DB. Current isolated container cannot DNS-resolve private github.com, so cannot run this harness without authorized checkout.
- Retain M00 NO-GO: no tests executed on exact new head, no authenticated Supabase user journey, no payment/MCP real client commission, no migration applied, no production release, no extra spend.


## 23 Nov 2026 — P0 source implementation, measured local tests and continuity

**Parent PR #34:** `588888b316be5ba2aa65cf7021916dfe9abddf92` (open/draft). **Stacked PR #40:** `providia-3/m04-country-confirmation-20261121`, most recent observed pre-handoff SHA `d0205f0e0c408876fb90fef46b1f8988f80a92a0` (fetch latest actual head again). Production still Vercel READY `dpl_HkVYaEnutsTL4S5T7EFo71tJ94XY`, SHA `14b7d43c2c167edb3bb89a62c34823472ab053d5`.

**Changed source:** `src/lib/auth/country-policy.ts`, `src/app/api/profile/signup-completion/route.ts`, `supabase/migrations/0140_signup_country_confirmation.sql` (STAGED ONLY), email/Google `src/components/auth/**` paths, `src/domain/learn/course.ts` (original full schema preserved plus distinct short-v1 validator), `src/lib/learn/catalog.ts` (approved content-hash publication gate), `src/lib/learn/source.ts`, `src/components/learn/CourseJourney.tsx`, and public course/lesson pages.

**Tests actually executed in local isolated environment:**
- Node v22.16 `node --experimental-strip-types --test tests/unit/country-policy.test.mjs`: **9 passed, 0 failed**. A first earlier run caught permissive whitespace and was corrected before final 9/9.
- Global TypeScript standalone `tsc --pretty false --noEmit --strict --target es2022 --module nodenext --moduleResolution nodenext src/lib/auth/country-policy.ts`: **PASS**.
- The tested module and Node test were local source copies (2,271 and 2,951 bytes), not a full authenticated checkout. Artifact `M04-LOCAL-TEST-RESULTS.txt` exists only in the model's active working container, not committed to GitHub.
- `tests/signup-country-enforcement.spec.ts`, `tests/unit/short-course-contract.spec.ts`: authored **NOT EXECUTED**. Native CI has zero-step jobs (`steps:null`), latest `45220090748` and `45220090736`. Full `npm ci`, typecheck, lint, build, Playwright, SQL rollback and real account/course journeys **NOT EXECUTED**.

**Live read-only Supabase snapshot:** 301 collector rows (216 live, 84 expired, 1 rejected), 302 canonical cycles (217 live, 84 expired, 1 rejected); all collector rows join canonical cycles at the same status and deadline (0 mismatches), but 46 live collector entries older than 21d. Current Growth OS runs 45 paused/4 completed. Original Completion Recovery `6aeaffd85e608191a4d4f9155c9e251e` remains disabled after unattended Supabase authorization failed. No production writes, migrations, schedules or provider operations in this work.

**M06 content:** `docs/providia-3/COURSE_CANDIDATES_100.json` contains 100 distinct curriculum hypotheses (20 per batch) with clearly differentiated category demand signals, per-course quality statuses, unverified title-level demand, accepted=0/live=0. `content/courses/_matrix/short-v1-approved.json` is empty; no 100-course quota publication shortcut. Actual first authenticated learning completion remains **NOT VERIFIED**. Do not treat fake store integration unit tests as real production evidence.

**Next exact engineering actions (not background promises):** 1) obtain authorized full private checkout/runner; 2) run exact-head `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npx playwright test --project=unit --project=desktop --project=mobile-chromium` and SQL migration/RLS tests; 3) fix breakages and collect artifacts; 4) test Google GIS/redirect, chooser deep-link, email OTP/retry, missing country, legacy users, guardian, consent opt-out and direct protected-route bypass; 5) independently verify a signed-in existing-course learner enrollment/checkpoints/graded assessment/accepted project/completion and preserve historical progress; 6) author and review short courses using the hash/approval gate and require actual accessible image files, not cards; 7) obtain founder choice among three unapproved visual directions, implement in real product; 8) reconcile production scholarship sources, restore existing recovery only with unattended credentials and shared-lease validation; 9) release only after staging and rollback evidence.

**Current release: NO-GO** for PRs #34/#40. For full milestone state and evidence see `docs/providia-3/EXECUTION_LEDGER_20261123.md`. This handoff deliberately does not mark M00–M15 complete.


## 2026-11-26 Founder-approved Tracks A–D continuation
The latest source/demand/code/test/production handoff is **`docs/providia-3/EXECUTION_TRACKS_AD_20261126.md`** on draft PR #42, branch `providia-3/tracks-a-d-integration-20261126`. Do not resume from a stale PR #40 SHA without checking the production PR #41 preservation merge. Evidence: 11/11 local isolated policy tests; full head runner `steps=null` and `logs_url=null`, not valid product tests. M04 0140/0141 migrations and flag not commissioned. 1/100 new short courses authored as unapproved draft; no new courses live. 200 full-course source files preserved; 51 live collector entries require freshness review. GSC Wizard subscription unavailable; Growth Completion Recovery paused (unattended authorization). Continue all M00–M15 independently where safe and keep exact code/test/production states explicit.
