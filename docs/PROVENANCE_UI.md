# M12 UI and trust layer: provenance, providers, source health

Providia explains what it knows, why, where it came from, when it was last checked, what changed and whether the source is healthy. This document describes the product surfaces; rules for the underlying network are in `docs/SOURCE_NETWORK.md`.

## Public surfaces (server-rendered, no client JS needed except the correction form's submit)

### "Where this comes from" (every opportunity page)
`src/components/provenance/WhereThisComesFrom.tsx`, built from `src/lib/sources/public-provenance.ts` (pure) and `public-provenance-server.ts` (loader). A collapsible `<details>` with six facts: deadline, opening status, funding, eligibility, provider, application link. Each shows value, source (official page link, source type and tier), last checked date, whether it changed since, a check-date state in the wording of `src/lib/trust-glossary.ts` (the public word "Verified" is never a label), and source health in plain language (healthy / could not be reached recently / restored). An unconfirmed fact says "not confirmed". The network overlay never downgrades what the listing record confirmed; unknown stays unknown.

Never output: flag reasons, reviewer notes, contacts, actors, editorial state, internal ids (asserted by unit tests).

### Change history
`ChangeHistory.tsx`. Real events only: deadline changed, reopened, closed, funding or eligibility changed, application link changed, source restored, plus the listing's own "changed" checks. Each has a date and what changed. Minor, unrecognised, degraded and no-change events are dropped; the same change recorded twice on one day appears once. Empty state says there are no recorded changes.

### Providers
`/providers` (paginated index) and `/providers/<slug>`: a canonical entity type of the discovery layer (`getEntityIndex`, `canonicalPathFor`, `jsonLdFor`, `relatedLinks`). Identity, only verified official domains, programmes and cycles with statuses, source health summary, last checked, and a correction form. Thin-page rule: a provider with no live or historical programme, an unknown slug or a malformed slug returns `notFound()`. No partnership or endorsement claim anywhere.

### Correction channel
`POST /api/sources/corrections` (`corrections-http.ts`, `corrections.ts`): strict schema (unknown fields rejected), body cap 8 KB, HTML-escaped echoes, evidence URL must be a public https URL, honeypot, per-client burst limit and per-provider hourly cap, a repeat of an open claim is acknowledged not stored twice, a listing that is not the provider's is indistinguishable from an unknown one (no IDOR probe). It calls the existing `source_submit_correction` function (a reviewable record). It never changes a listing.

## Admin: `/admin/sources`
`src/app/admin/sources`, `src/components/admin/sources/SourcesConsole.tsx`, `GET /api/sources/admin` and `POST /api/sources/admin/action`, both behind the repo admin check. Shows sources by status and health, queue depth, oldest check, never-checked and failed sources, stale verification, recent change events and flags, open fact flags, domain verification, the correction queue and the audit trail.

Actions (strict discriminated schema, idempotent: repeating one answers `already` and writes no second audit row; database guard messages map to stable codes and the database text is never returned): clear flag with note, set domain verification, review correction, apply correction, set ownership.

## Correction workflow end to end
submitted (public form) -> under review (editor) -> accepted or rejected (editor, note) -> applied. Accepting opens a fact-level review flag (0043). Apply (`public.provenance_apply_correction`, migration 0097) records evidence through the existing M3 gate `private.m3_record_fact_evidence` only: the accepted correction must name a listing, the evidence must come from an official source (tier 1 or 2) of that listing, it is stored as supported/reviewed (never verified; strict verification stays a separate editorial decision), the open flag is cleared with the editor as actor, a second apply returns the first evidence id, and an `applied` row is written to `source_audit_log`.

## Migrations
- `0096_provenance_admin_read_models.sql`: views `provenance_source_overview`, `provenance_stale_verification` (security_invoker, revoked from all client roles).
- `0097_provenance_apply_correction.sql`: service-role-only function above.

SQL tests: `tests/sql/provenance-views.sql`, `tests/sql/provenance-apply.sql`.

## Tests
`tests/unit/provenance-*.spec.ts` (loaders, wording, leaks, providers, correction intake, admin actions, migration text); `tests/provenance-pages.spec.ts` (Playwright against a running server: opportunity panel and history, provider index and page, axe serious/critical, 375px, console errors, 404s, API validation, admin closed to the public). Run against `next dev` with `PW_BASE_URL`; from a worktree `next.config.ts` needs `turbopack.root` set to the main checkout (do not commit that).
