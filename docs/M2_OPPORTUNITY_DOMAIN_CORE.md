# Providia M2 — Opportunity Domain Core

Status: implementation branch only. This document does **not** authorize production migration, merge, deployment, M3 provenance/change intelligence, or M5 URL migration.

## Frozen parent

- Repository: `VictorCyberDev/Providia-`
- Production branch: `claude/modest-pascal-y5o1bu`
- M2 parent: `4680b786270f2fa62c4c58abc9baf2a0c203d732`
- M2 branch: `milestone-2-opportunity-domain-core`

## Purpose

M2 separates permanent funding-domain identity from Providia's current public listing slug.

The new model is:

`Provider -> Programme -> Cycle`

- **Provider** is the organization responsible for a programme.
- **Programme** is the durable recurring opportunity identity.
- **Cycle** is one exact intake/round/year of that programme.
- **legacySlug** is the existing public `/s/<slug>` identity retained for compatibility during M2.

Existing public URLs, collector cadence, reviewed-content precedence, Paystack, user state and Vault behavior are unchanged.

## Compatibility strategy

M2 is shadow-first rather than a big-bang migration.

1. `scripts/build-opportunities.mjs` derives a deterministic domain identity for every reviewed/static and collected listing while keeping `Opportunity.id === Opportunity.slug`.
2. The current public `Opportunity` model gains an optional `domain` object. Existing UI can ignore it.
3. Migration `0021_m2_opportunity_domain_core.sql` creates server-only normalized Provider, Programme and Cycle tables.
4. `collected_opportunities` remains the collector/publication source of truth during M2.
5. A non-blocking database trigger mirrors collector writes into the shadow graph. A graph collision/error is stored on the collected row and does not reject the legacy listing write.
6. Existing collected rows are backfilled through the same trigger path.

Reviewed JSON files remain editorial source records during M2. Their domain identity is projected deterministically at build time. M3 may introduce stronger source/provenance persistence; M5 owns any public canonical/redirect migration.

## Stable identity rules

Default IDs are transparent and deterministic at first import:

- `provider:<provider-slug>`
- `programme:<provider-slug>:<programme-slug>`
- `cycle:<legacy-slug>`

A programme slug removes a trailing year/range or `class/cohort/intake` year when that pattern is present. A cycle key uses an explicit override first, then a year/range found in the slug/title, otherwise `one-off:<legacy-slug>`.

These are *initial identity derivation rules*, not permission to recompute an already-established ID during a later URL migration. Explicit `domain` overrides freeze identity when inference is insufficient or ambiguous.

## Domain taxonomy

The richer domain kind is separate from the existing UI-facing `Opportunity.type` field.

Supported domain kinds:

- scholarship
- bursary
- fellowship
- grant
- award
- competition
- internship
- graduate_programme
- traineeship
- accelerator
- research_opportunity
- exchange
- training
- conference
- other

This distinction lets the current product continue operating while Providia evolves toward the broader global education-opportunity taxonomy.

## Database graph

`public.opportunity_providers`

- durable provider ID/slug/name
- optional website URL

`public.opportunity_programmes`

- durable programme ID
- provider FK
- programme slug/name
- semantic kind
- lifecycle status

`public.opportunity_cycles`

- durable cycle ID
- programme FK
- cycle key
- current legacy/public slug
- exact title/status/open/deadline
- level/field/destination summary
- funding/eligibility/requirements summary
- official/application/source URL pointers
- verification state
- change state
- source origin

Fact-level evidence, source snapshots, structured diffs and material-change review are explicitly M3 scope.

## Server-only boundary

The M2 graph is not a new public API.

- RLS is enabled.
- `anon` and `authenticated` table privileges are revoked.
- `service_role` receives the graph data privileges needed for collector/server work.
- No client is migrated to direct graph reads in M2.

## Migration rollout order

When M2 is independently reviewed and explicitly approved for closure:

1. Re-verify production is still descended from the M2 parent/approved baseline.
2. Verify exact reviewed M2 head and green CI.
3. Apply `0021_m2_opportunity_domain_core.sql` before application deployment.
4. Verify all existing collector rows received either a `domain_cycle_id` or an explicit `domain_sync_error`.
5. Require zero unexplained sync errors before merge/deployment.
6. Verify Provider/Programme/Cycle counts and FK integrity.
7. Re-run Supabase security/performance advisers and classify only the M2 delta.
8. Merge/deploy the reviewed application head.
9. Run production smoke checks and confirm existing public opportunity URLs/content are unchanged.
10. Do not authorize M3 until M2 parity is accepted.

## Regression invariants

M2 must not change or weaken:

- current public opportunity slugs/canonicals/redirects
- reviewed JSON precedence over collector duplicates
- collector discovery/process/publish cadence
- current eligibility/matching behavior
- Paystack verification/entitlement/refund contracts
- `user_state` or Vault ownership/privacy
- Plus entitlements
- admin/private noindex boundaries
- sitemap/indexing behavior

## Explicitly out of scope

- fact-level provenance
- source registry/history/snapshots
- source diffing or material-change detection
- public Programme canonical migration
- Search Surface Compiler
- Requirement Graph public search surfaces
- explainable eligibility redesign
- Funding Command Center
- application state normalization
- provider accounts/claimed listings
- M3 or later work
