# Providia 3.0 — Evidence-based M00–M15 continuation checkpoint
Recorded 23 November 2026. Parent branch PR #34: `588888b316be5ba2aa65cf7021916dfe9abddf92`; stacked implementation PR #40 at observed pre-report SHA `8d51434cce0481ca07a256262689e383bc1f67bb`.

## Release and test truth
- Production Vercel READY and aliased to `providia.app`: `dpl_HkVYaEnutsTL4S5T7EFo71tJ94XY`, exact production SHA `14b7d43c2c167edb3bb89a62c34823472ab053d5`. NO deploy, merge or production migration performed here.
- Repo/Actions: PR #34 open draft and unmerged; PR #40 open draft stacked and unmerged. GitHub Actions examples `44725615688`, `44725615623`, `44655880090`, latest PR #40 `45220090748` and `45220090736`: concluded failure with `steps=null` and `logs_url=null`. Not executed tests; do not call code red or green.
- Permitted full checkout: NOT obtained. Local shell cannot resolve private github.com. No `npm ci`, full `tsc`, Playwright, production build, authenticated Supabase user flow or Paystack end-to-end accepted. This release is NO-GO.
- Actual execution of standalone source-consistent M04 policy: Node v22.16.0 `node --experimental-strip-types --test tests/unit/country-policy.test.mjs` PASS 9/9; `tsc --noEmit --strict --target es2022 --module nodenext --moduleResolution nodenext src/lib/auth/country-policy.ts` PASS. Exact local tests and cloned module were 2,951 and 2,271 bytes respectively. These are not exact-head repository acceptance.
- Auth browser specs `tests/signup-country-enforcement.spec.ts` authored NOT RUN. M06 `tests/unit/short-course-contract.spec.ts` authored NOT RUN; its fake-store chain is synthetic not a real authenticated learner. SQL migration staged NOT applied.

## Implemented, source-only code and guardrails
- M04: `src/lib/auth/country-policy.ts` validates supported two-letter countries, `countrySource=manual`, explicit Terms, and fails closed if persistence fails; `src/app/api/profile/signup-completion/route.ts` checks authenticated confirmed user, same-origin, ISO country list, and writes server confirmation timestamps. `supabase/migrations/0140_signup_country_confirmation.sql` adds compatible nullable fields and checks without backfilling consent. **Test migration on isolated staging before production**.
- M04: `src/components/auth/screens/SignupStart.tsx` blocks `?chooser=1` auto-OAuth; email details/checks require explicit country; `src/components/auth/finishGoogle.ts` routes newly created/incomplete Google to a resumable completion page; `SignupGoogle.tsx` revalidates provider with `supabase.auth.getUser()` and asks Terms without pre-acceptance; `Verify.tsx` permits verified-OTP persistence retry; `session.ts` requires the server confirmation before client completion; `signupDraft.ts` optional reminders default off. Need follow-up review of direct authenticated app access for incomplete new accounts and legacy/guardian flows.
- M06: `src/domain/learn/course.ts` retains historical `courseSchema` unchanged and adds validated `short-v1` with 30–90 min/3–7 lessons, original/rights-attributed local visual + text alternative, meaningful exercises, 5–12 item assessment and required project. `src/lib/learn/catalog.ts` and `source.ts` accept both; the public catalogue **withholds short courses without matching explicit reviewed version and exact SHA256 content hash** in `content/courses/_matrix/short-v1-approved.json` (currently empty). No mass auto-publication. Assessments, scoring, completion and certificates reuse the historical server infrastructure, synthetic integration regression written.
- M06: `src/app/(web)/learn/[slug]/[lessonId]/page.tsx` renders accessible local short-course diagrams, disclosure and text fallback. `src/components/learn/CourseJourney.tsx` and `src/app/(web)/learn/[slug]/page.tsx` now add a genuine text-first learning-to-proof progress map on existing course pages, without changing historical content hashes, enrolled state or migrations.
- M06 research: `docs/providia-3/COURSE_CANDIDATES_100.json` contains all 100 canonical title hypotheses from approved mandate, exact five groups of 20, category-level WEF/Coursera/2U citations, preliminary strategic-fit scores clearly marked not demand proof, overlap flags, and individual incomplete publication stages. 0 courses authored/published/accepted by this checkpoint. External cohorts were NOT personally downloaded or statistically sampled.
- M02: three separate original static unapproved desktop/mobile brand concept comparisons were generated in this conversation preserving P/star and green; no founder direction chosen, coded globally, or deployed.

## M00–M15 acceptance ledger (no milestone is ACCEPTED)
| Milestone | Verified baseline / delta | Status | Tests/deployment | Required next action |
|---|---|---|---|---|
| M00 Production Truth | PR #34 preserved; Vercel SHA verified, Actions jobs no steps | IN_PROGRESS | No exact-head full tests; production unchanged | Authorized full checkout, migration diff, typecheck/lint/build + browser/release proof |
| M01 Customer Demand & Behavior | Existing 17k+ analytics records; earlier 30-day event aggregate in `LIVE_ACTIVATION_AND_LEARNING_BASELINE_20261121.md` | IN_PROGRESS | Read-only SQL only | Event id/dedupe, consent, SQL cohort reliability, recruit real participants |
| M02 Brand Constitution | Three unapproved visual directions, P/star/green retained | IN_PROGRESS | Static illustration only, not live UI | Founder chooses one, then code/design/a11y gate |
| M03 Design System | Existing tokens preserved; new course progress visualization | IN_PROGRESS | No browser/axe/performance PASS | Reusable accessible components and all-state screenshot QA |
| M04 Country + First Value | Multiple real auth flows changed; supported country/Terms server boundary; non-destructive migration staged | IMPLEMENTED_UNVERIFIED | Local pure policy 9/9 and isolated TS PASS; full auth/browser NO RUN | Fix remaining bypasses; staging migration; email+Google+guardian+legacy authenticated E2E |
| M05 Experience Redesign | PR #34 route and application continuity source preserved | IN_PROGRESS | No complete route regression | Implement chosen theme and verify all private/public routes |
| M06 Learn + 100 | Historical course schema preserved; short-v1 schema, gate, journey UI coded; 100 candidates registered as unvalidated | IN_PROGRESS | Short-course/fake-store tests authored NOT RUN; zero new live courses | Authenticate existing learner end-to-end, all course audit, content/visuals, then five reviewed publication batches |
| M07 Momentum & Evidence | Existing local Vault/applications and learner_evidence preserved | IN_PROGRESS | No production outcome proof | User-owned portfolio and recovery from saved work |
| M08 Paths Pilot | Three price hypotheses retained, not sales | BLOCKED | No verified buyers | Build/commission real kits with buyer consent and provider receipts |
| M09 Commerce | Existing Paystack retained | IN_PROGRESS | No one-time order/refund sandbox acceptance | Order/idempotent webhook/fulfillment/refund security |
| M10 Plus | Existing paid/administrative/trial primitives preserved | IN_PROGRESS | No new charge or active-margin proof | Reconcile provider subscription and regional value |
| M11 Opportunities & Search | Live read-only 23 Nov: 301 collected rows: 216 live, 84 expired, 1 rejected; 302 canonical cycles: 217 live, 84 expired, 1 rejected. All collected rows join same-status canonical cycles; 0 deadline mismatches, 0 domain-sync errors; 46 of 216 live rows older than 21d | IN_PROGRESS | SQL only; official links not individually rechecked | Re-verify stale official cycles, ensure source confidence, runtime/sitemap verification |
| M12 Distribution | Existing `growth_runs`: 45 paused, 4 completed at Nov23 check. Original Completion Recovery task `6aeaffd85e608191a4d4f9155c9e251e` disabled since Nov14 for unattended SQL authorization | BLOCKED | No verified outbound provider receipts | Re-enable ONLY after unattended SQL permission and shared lease safety, no duplicate task |
| M13 MCP | PR #34 runtime/trust work preserved | IMPLEMENTED_UNVERIFIED | No real ChatGPT/Claude tool calls | Client protocol and privacy validation after safe release |
| M14 Institutions | Directory assets preserve no stationery license | BLOCKED | No signed pilot | Authorized university/NGO/customer pilots and institution rights |
| M15 Commissioning | No code accepted as production outcome | BLOCKED | NO-GO | Exact-head tests, staging migration, rollback, paid/learning/MCP acceptance |

## M11 reproducible SQL (read-only, aggregate only)
```sql
select c.status collected_status, cy.status canonical_status, cy.verification_state,
       count(*) as rows, count(*) filter (where c.deadline is distinct from cy.deadline) as deadline_mismatch
from public.collected_opportunities c
left join public.opportunity_cycles cy on cy.id = c.domain_cycle_id
group by 1,2,3;
```
This confirms structural alignment, NOT primary-source scholarship eligibility/deadline independence. No personally identifying rows were retrieved.

## Critical blockers (precise)
1. Complete native private checkout/full authenticated tests in authorized environment (not available here). Zero-step CI failures likely upstream runner/account quota; do not assert exact cause without billing evidence.
2. New signup route requires successful migration + Google/client OAuth test; direct authenticated app access on an incomplete newly created account, existing account with missing country, child/guardian and code link account journeys still require independent acceptance; **not safe to deploy**.
3. No real Learn user authentication was available; the fake-store chain validates service logic only when actually run later. Real project submission/reviewer acceptance and completion cannot be fabricated.
4. Three brand visuals are concepts; founder has not chosen the final direction. Remaining M00–M15 scope active but unaccepted.
5. Original existing Completion Recovery is disabled; current conversation's Supabase access does not prove unattended scheduler permissions. Do not silently enable.
