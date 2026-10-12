# Providia M2 — Opportunity Domain Core

Status: **CLOSED AND APPROVED FOR PRODUCTION**.

M2 establishes permanent Provider → Programme → Cycle identity beneath Providia's existing public listing slugs without changing current public URLs, canonicals, sitemap behavior, collector cadence, payments, user state, Vault, Plus entitlements, or M3+ functionality.

## Production baseline and release

- Repository: `VictorCyberDev/Providia-`
- Production branch: `claude/modest-pascal-y5o1bu`
- M2 parent: `4680b786270f2fa62c4c58abc9baf2a0c203d732`
- Reviewed M2 head: `4f660f69b1ae388f6fcd640f66b0aa8c587e80bd`
- M2 merge commit: `738ca391e4f123ac25293f114b28e8d28424bdef`
- PR: `#2`

## Domain model

`Provider -> Programme -> Cycle`

- **Provider** is the organization responsible for a programme.
- **Programme** is the durable recurring opportunity identity.
- **Cycle** is one exact intake/round/year of that programme.
- **legacySlug** remains the current public `/s/<slug>` compatibility identity until the controlled M5 URL migration.

Default first-import identities are transparent and deterministic:

- `provider:<provider-slug>`
- `programme:<provider-slug>:<programme-slug>`
- `cycle:<legacy-slug>`

Collector identities are anchored into `record.domain` after the first successful resolution. Later mutable title/provider edits therefore do not silently re-key an established entity. Explicit editorial domain overrides remain available for ambiguous identity cases.

## Compatibility strategy

M2 is shadow-first rather than a big-bang migration.

1. `scripts/build-opportunities.mjs` derives domain identity for every reviewed/static and collected listing while preserving `Opportunity.id === Opportunity.slug`.
2. The compatibility `Opportunity` model carries optional `domain` metadata that existing UI can ignore.
3. `collected_opportunities` remains the production collector/publication source during M2.
4. The normalized graph is server-only infrastructure, not a new public API.
5. Collector graph synchronization is non-blocking: a graph error is recorded on the collector row and cannot reject the existing listing write.
6. Reviewed JSON precedence, matching, indexing, payment and user-state behavior remain unchanged.

## Global identity rules

Provider normalization is aligned between JavaScript and PostgreSQL:

- accent/Unicode normalization is deterministic;
- slug semantics do not diverge by arbitrary app-only length truncation;
- fully non-Latin names can fall back to the official host rather than collapsing into a shared `unknown-provider` identity;
- ambiguous provider/programme identity is not guessed and can use an explicit editorial override.

## Domain taxonomy

M2 adds a richer domain taxonomy without replacing the current UI-facing `Opportunity.type` field:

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

## Database graph

### `public.opportunity_providers`

Durable provider ID, slug and name. M2 does not infer a provider corporate website from a programme/application URL.

### `public.opportunity_programmes`

Durable programme ID, provider relationship, programme slug/name, semantic kind and lifecycle status.

### `public.opportunity_cycles`

Durable cycle ID, programme relationship, cycle key, legacy slug, title/status/dates, level/field/destination summaries, funding/eligibility/requirement summaries, current official/application/source pointers, verification state, change state and source origin.

Fact-level evidence, source snapshots, structured diffs and material-change review remain M3 scope.

## Production migrations

Applied and verified in order:

1. `0021_m2_opportunity_domain_core.sql`
2. `0022_m2_anchor_domain_identity.sql`
3. `0023_m2_harden_domain_helper_search_paths.sql`

`0022` is intentionally non-destructive. An initially proposed cleanup of unreferenced shadow rows was removed rather than bypassing migration safety controls; closure verifies zero orphans instead.

## Production parity gate

At closure verification:

- collector rows: **59**
- synchronized rows: **59/59**
- anchored `record.domain` rows: **59/59**
- cycle anchor matches: **59/59**
- legacy-slug anchor matches: **59/59**
- sync errors: **0**
- providers: **59**
- programmes: **59**
- cycles: **59**
- orphan providers: **0**
- orphan programmes: **0**
- unreferenced cycles: **0**

The graph is expected to grow as the collector adds legitimate new opportunities; the invariant is that all current rows must synchronize/anchor or carry an explicit reviewable sync error.

## Security boundary

- RLS is enabled on all three graph tables.
- `anon` and `authenticated` direct table privileges are revoked.
- `service_role` has the required server-side graph privileges.
- The collector mirror is an internal `SECURITY DEFINER` trigger with client execution revoked.
- Private domain helper functions have fixed `search_path=pg_catalog` where applicable.
- The M2-specific mutable-function-search-path adviser warning was cleared before merge.
- RLS-with-no-policy notices on these graph tables are intentional in M2 because the graph is server-only and client table privileges are revoked.

Pre-existing project adviser items such as public-schema `pg_net`, account-level leaked-password protection, selected authenticated `SECURITY DEFINER` RPCs, legacy FK notices and `private.trial_claims` primary-key design remain outside M2 and were not silently altered.

## Validation

The exact reviewed head passed:

- dependency install
- TypeScript typecheck
- lint
- production Next.js build
- production-server startup
- Playwright unit/mobile/desktop validation

Adversarial review covered identity stability, app/SQL normalization parity, collision behavior, global provider normalization, trigger/table privileges, migration safety, collector compatibility and milestone boundaries. All concrete findings were repaired before closure and no unresolved review threads remained.

## Regression invariants

M2 does not change or weaken:

- current public opportunity slugs/canonicals/redirects;
- sitemap/indexing behavior;
- reviewed JSON precedence over collector duplicates;
- collector discovery/process/publish cadence;
- current eligibility/matching behavior;
- Paystack verification/entitlement/refund contracts;
- `user_state` or Vault ownership/privacy;
- Plus entitlements;
- admin/private noindex boundaries.

## Explicitly out of scope

- fact-level provenance;
- source registry/history/snapshots;
- source diffing or material-change detection;
- public Programme canonical migration;
- Search Surface Compiler;
- Requirement Graph public search surfaces;
- explainable eligibility redesign;
- Funding Command Center;
- application-state normalization;
- provider accounts/claimed listings;
- M3 or later implementation.

M3 remains unauthorized until the production M2 deployment and post-deploy smoke/parity verification are complete.