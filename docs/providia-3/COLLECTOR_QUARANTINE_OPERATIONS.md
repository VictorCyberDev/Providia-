# M00 collector editorial quarantine — commissioning and safe operations

**Status (20 November 2026):** implemented as **staged source code in draft PR #34**, NOT migrated, commissioned, tested, or deployed. The emergency NNPC–SNEPCo / 100x runtime guards remain active in the PR until the durable database workflow has been rehearsed and the initial cases have been confirmed. Do not remove those fallbacks prematurely.

## Architecture and authoritative state

- `public.collected_opportunities.status` gains `quarantined` only after approved migration `0138_collector_editorial_quarantine.sql`. Public RLS already exposes only `status='live'`; REST ingestion in `src/data/runtime.ts` also queries only `status=eq.live`. A quarantined row remains stored, and existing browser-local saved applications, statements and letters are preserved.
- `public.collector_quarantine_cases` records the latest open/cleared state, human actor, reason, source evidence and independent reviewer.
- `public.collector_quarantine_events` is immutable, append-only evidence for transitions, including before/after state and record hash; UPDATE/DELETE rejected via the existing M3 history trigger. Neither table is publicly readable or mutable.
- `public.collector_quarantine_decide` is the **only approved transition** and has EXECUTE granted exclusively to `service_role`. New tables expose service-role SELECT but not direct INSERT/UPDATE/DELETE. The function checks action, actor, URL, note, current state, reviewer separation and M3 strict verification. A trigger prevents direct republishing of a still-open quarantine.
- Authenticated admin route `/api/admin/collector-quarantine` reuses `adminOnly` (confirmed admin identity, allowlist, cross-site mutation rejection) and derives the actor from the authenticated session. The privileged service key is never exposed to the browser. `/admin/collector-quarantine` provides bounded review controls and audit visibility.
- **Clearance is not verification.** A second authorized reviewer may clear only after the existing canonical M3 cycle has fresh `strict_verified=true`, the saved record explicitly confirms official source and deadline with a recent checked-at date, and a new HTTPS source with rationale is recorded. If the deadline is already passed, a cleared row becomes `expired`, not `live`.

## Initial case backfill — staged, not executed

Migration includes conditionally opening cases **only when the stored source still matches**:
1. `2026-nnpcsnepco-national-university-scholarship-award` pointed to official 2025 provider scheme `NNPCLTDSNEPCo25` while carrying a 2026 label.
2. `100x-impact-150000-funding-opportunity-for-high-impact-ventures-2026-2027-cycle` advertised 30 November 2026 but provider's official 2026/27 cohort closed applications in November 2025.

The existing emergency source-code filters remain until the migration, source corrected-record reconciliation and release tests demonstrate identical or stricter protection.

## Safe acceptance and release protocol

1. Obtain authenticated **full** exact-head repository checkout on an isolated Node 22 host with no paid GitHub Actions; record `git rev-parse HEAD`.
2. Run `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, both university integrity checks, all relevant Playwright unit/browser suites. Do not treat source review as execution.
3. On a **disposable local PostgreSQL** installation with the Supabase role/schema stubs, run `scripts/rehearse-migrations.sh`. This replays the new migration and `tests/sql/collector-quarantine.sql`; confirm grants, duplicate decision idempotency, direct republish rejection, immutable audit and failed nonindependent clearance. Run Postgres security advisors when accessible.
4. Verify the admin API returns 401/403 to unauthorized requests and rejects cross-origin mutations. Test real authorized editor identity, case audit and two distinct reviewer accounts against isolated test records. No production user data in test fixtures.
5. Use an authorized test account for Explore → Save → Applications → Detail → Statement and a quarantined/expired opportunity; confirm draft continuity, no official submit button, no false active/urgent count, desktop/mobile and WCAG checks.
6. Require human editorial sign-off on the two initial provider URLs before authorizing migration. Validate existing production data and official source again before applying; the migration may backfill exact matches and must not be applied as a debugging shortcut.
7. After all release checks, explicitly approve the migration and merge/deploy separately. Review public catalogue, MCP search/fetch/eligibility, indexed pages and save-continuity state. Verify both quarantined records remain withheld, the events are auditable and no unrelated rows were altered.
8. Only then remove hardcoded 100x / NNPC legacy safeguards in a later reviewed change, retaining database state as the authoritative source. Never auto-clear a quarantined row by updating its deadline.

## External blockers

GitHub Actions monthly included allowance exhausted (owner-confirmed). No new paid infrastructure authorized. The current isolated container cannot resolve GitHub for private repo checkout, so `npm ci`, PostgreSQL replay, exact-head tests and authenticated browser E2E **have not been run here**. Existing Providia Completion Recovery scheduler remains **disabled** after unattended Supabase approval failure and must not be restarted until that worker environment is authorized. M00 release remains NO-GO.

**Official source research:** https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo25 and https://www.100ximpact.org/what-we-offer. Source checks must be repeated at commissioning time.
