# Providia — current-state audit
**Audit date:** 2026-12-27  
**Scope:** GitHub repository and open PRs, Vercel production deployment, Supabase production schema and aggregate data.  
**Production mutation policy:** read-only during this audit. No production SQL, migrations, deployments, merges, contact imports or publishing actions were executed.

## 1. Source-of-truth and release state

| Surface | Verified state |
|---|---|
| GitHub repository | `VictorCyberDev/Providia-` |
| Default branch | `claude/modest-pascal-y5o1bu` |
| Default-branch head used by the Dec 23–24 SEO stack | `f7cf57ca2e006b630a0b8243beca0390aec3ef99` |
| Vercel project | `providia` |
| Production deployment | Ready (created 2026-11-24); commit `abfd04908cbb0bb26f54f30a75e99648efdb21ee`; deployment `dpl_4TYswbEmXA89oxo4GYEaQmVKX3xe` |
| Public domain | `https://providia.app` |
| Vercel runtime errors | No records returned for the preceding seven days |
| PR #34 | Draft, 52 commits / 70 changed files, head `588888b...`, base `14b7d43...`, currently non-mergeable |
| PR #54–56 | Open, deliberately stacked; #54 targets default, #55 targets #54, #56 targets #55 |
| PR #57 | Open separately; its current lint failure includes baseline files outside its diff |

**Important release distinction:** production is still the Vercel deployment at `abfd049...`. The newer default-branch head and the open PR stacks are not proof of a production release. Hostinger deployment documentation in an open branch is not proof that production has moved to Hostinger.

## 2. Production Supabase snapshot

Project: `lspjcibznfeqvwoqpquz`. Queries in this audit were read-only.

### Identity and activation

| Metric | Current count |
|---|---:|
| Auth users | 300 |
| Profile rows | 300 |
| Synced `user_state` rows | 291 |
| Onboarded users in `user_state` | 238 |
| Analytics events | 21,588 |

### Opportunities

| Metric | Current count |
|---|---:|
| Raw collected opportunities | 327 |
| Opportunity programmes | 528 |
| Opportunity cycles | 528 |
| Providers | 292 |
| Sources | 516 |
| Fact-evidence rows | 2,153 |
| Rows in `public_verified_opportunity_catalogue` | 170 |

These are different layers of the opportunity system; they must not be described as 1,313 unique live opportunities.

### Learning

| Metric | Current count |
|---|---:|
| Course versions | 13 |
| Enrolments | 20 |
| Learning sessions | 26 |
| Lesson progress rows | 3 |
| Assessment attempts | 0 |
| Course completions | 0 |
| Learner evidence rows | 0 |

The production learning loop is not yet demonstrating meaningful learner completion. A populated course catalogue or successful build is not evidence of learner activation.

### Country coverage and consent

Of 291 synced users:

| Country state | All synced users | Onboarded users |
|---|---:|---:|
| IP-derived country suggestion | 230 | 188 |
| Manually selected country | 29 | 23 |
| No country | 32 | 27 |

An IP-derived country is not an affirmative user confirmation. The existing signup flow previously stored an IP-derived suggestion as if it were settled. This is the basis for the M04 country-confirmation work.

The separate `profiles.country` column is empty for all 300 profile rows because the live auth-user trigger inserts only profile ID and full name. The app's current country state is stored in `user_state.state.profile`. The M04 migration therefore backfills only the 29 legacy manually selected values and leaves IP-derived suggestions untouched.

The dedicated `consents` table currently has zero rows. The existing digest preference in `user_state.state.consents.digest` is the only positive consent evidence found: **6 of 291** users have `on=true` with both a version and timestamp. This matters for any Brevo import: absence of an opt-out is not consent.

### Growth and distribution

| Metric | Current count |
|---|---:|
| Growth runs | 88 total: 84 paused, 4 completed |
| Distribution jobs | 161 total: 130 sent, 21 exported, 10 failed |
| Sent jobs with external IDs | 129 |
| Growth events | 1 |
| Daily growth metrics | 7 |
| KPI snapshots | 1,231 |

The paused runs are primarily blocked by no enabled channel targets or automation not being enabled for an active channel. This is a safety stop, not permission to activate unattended publishing. The 130 sent records are historical job records; they should not be represented as independently verified provider receipts without checking their external IDs.

## 3. Security findings

1. Supabase reports one critical security finding for `public.public_verified_opportunity_catalogue`, a SECURITY DEFINER-style view. It is intentionally the curated public projection; the underlying opportunity tables do not have anonymous/authenticated SELECT policies, so changing it to security-invoker without a data-access redesign would break the public catalogue.
2. The same view currently has broad ACL entries for anon/authenticated, including DML privileges that are not needed for a public read projection. A least-privilege migration should revoke all and re-grant SELECT only after confirming all callers.
3. RLS-disabled tables exist in `private`, `vault`, and `reconcile_safety_20261030`. Those schemas do not grant USAGE to anon/authenticated, so they are not currently exposed through those client roles. Do **not** blanket-enable RLS: it can block legitimate service operations and requires explicit policies.
4. Authenticated users do not have direct UPDATE on `public.profiles`. Country persistence must use a narrowly scoped RPC that binds the write to `auth.uid()`, not a broad table grant.

## 4. Migration integrity

- The latest tracked production migration version returned by `supabase_migrations.schema_migrations` is `20261225140254`.
- The production view `public.seo_acquisition_funnel` exists and contains 1,653 rows. The corresponding `0143` SQL exists in the open SEO branch, but version `0143` is not present in the migration-history query. This is a migration-ledger reconciliation item, not evidence that the view is absent.
- Migration prefixes collide across open branches: current default has `0138_public_verified_opportunity_catalogue.sql`; PR #34 adds `0138_collector_editorial_quarantine.sql`; PR #30 and PR #31 also introduce `0138`/ `0139` files. These branches must not be merged blindly. New migrations should use a monotonic timestamp after `20261225140254`.

## 5. PR preservation and integration state

- **PR #33, #36, #37, #38:** merged. Preserve the live catalogue, global institution directory, editorial guides/deadline hub and global acquisition work already delivered.
- **PR #34:** preserve as the M00 integration source. It stages MCP runtime integration, collector trust/quarantine, saved-application continuity, expiry/readiness guards, navigation/Learn/CI repairs and the `docs/providia-3` operating pack. It is not safe to merge as-is: it is based on an older base, conflicts with later default-branch migrations, and exact-head CI jobs failed before producing step/log evidence.
- **PR #28:** separate growth-run recovery implementation; review as a source, not a blind cherry-pick.
- **PR #29:** send-eligibility UX guard; overlaps the Growth OS UI work in PR #30.
- **PR #30:** broad Growth OS/Fit Check work; migration numbers collide with other branches.
- **PR #31:** Ambassador OS work; its `0138`/`0139` migrations collide with PR #30 and PR #34.
- **PR #32:** structured collector extraction; the useful structured-page-text work was selectively incorporated into PR #34. Do not duplicate it.
- **PR #35:** Brevo contact batch importer. Its original eligibility logic treated absence of opt-out as eligibility. It has been patched to require verified email plus `digest.on=true`, version and timestamp, and an explicit dedicated-list/automation-disabled acknowledgement. It remains dry-run by default; no import was executed.
- **PR #39:** global university document directory and neutral preparation drafts. It does not establish permission to reproduce official stationery, seals or letterheads. Preserve its fail-closed authorization boundary.
- **PR #54–56:** current SEO/catalogue/funnel stack. PR #56's pre-fix Playwright run had 3,031 passes, 70 skips and one failure caused by a trigger-only function missing from the test allowlist. The allowlist/test wording has been corrected on its branch; exact-head CI must still be green before merge.
- **PR #57:** its current lint run reports unescaped-entity errors in existing files outside its changed-file set. Rebase/retarget onto the current stack and rerun before attributing those errors to PR #57.

## 6. Current execution gates

1. Keep production on the verified Vercel deployment until the complete release candidate passes.
2. Reconcile PR #34 against current default and re-sequence its migration before integrating it.
3. Require exact-head TypeScript, lint, unit, browser, SQL/migration and production-smoke evidence.
4. Finish the country-confirmation flow before claiming M04 complete.
5. Do not activate Growth distribution or run Brevo imports without explicit operator approval and positive consent evidence.
6. Resolve the curated public-view ACL and SECURITY DEFINER design without exposing underlying opportunity tables.
7. Close the learning activation gap with real end-to-end learner journeys and completion evidence.

**No production migration, production database write, merge or deployment was performed as part of this audit.**
