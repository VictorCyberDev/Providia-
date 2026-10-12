# Providia M3 — Editorial, Provenance & Change Intelligence

Status: **implementation/review branch only**. This document does not authorize production migration, merge, deployment, M4 Control Room work, M5 URL migration, or public reinterpretation of the legacy `Verified` badge.

## Frozen baseline

- Repository: `VictorCyberDev/Providia-`
- Production branch: `claude/modest-pascal-y5o1bu`
- M3 parent: `6c9bbfc6bb259fa5c1fff34b8c922d48dc5e7a38`
- M3 branch: `milestone-3-editorial-provenance-change-intelligence`

## Purpose

M2 established permanent `Provider -> Programme -> Cycle` identity. M3 adds durable evidence, editorial history and change intelligence beneath each cycle so Providia can answer:

- what source supports a fact;
- what immutable source observation was reviewed;
- when the source was checked;
- what exact fact-evidence rows were used to grant verification;
- who performed editorial review;
- whether sources conflict;
- what changed between checks;
- whether a change is material;
- whether the cycle must be re-verified;
- why Providia currently considers a cycle strictly verified.

M3 is additive. Existing public `/s/<slug>` routes, current collector publication, current eligibility/matching, Paystack/Plus, user state, Vault, sitemap and robots remain compatibility contracts.

## Source hierarchy

| Tier | Type | Meaning |
|---|---|---|
| 1 | `official_owner` | Programme/provider owner page |
| 1 | `official_application` | Official application portal |
| 2 | `official_announcement` | Official announcement/news release |
| 3 | `reputable_secondary` | Credible secondary reporting/discovery |
| 4 | `community_discovery` | Community/social/discovery lead only |

Tier is evidence quality, **not automatic verification**. A Tier-1 URL does not make every claim on a cycle verified.

Source identity and classification are immutable once created. A redirect or classification correction creates a replacement source and retires the old source so historical evidence cannot silently gain a higher tier later.

## Editorial lifecycle

Primary lifecycle:

`DISCOVERED -> SOURCE CAPTURED -> STRUCTURED -> EDITORIAL REVIEW -> VERIFIED -> PUBLISHED -> MONITORED`

A material source change sends the cycle to:

`REVERIFY REQUIRED -> EDITORIAL REVIEW -> VERIFIED`

Additional terminal/exception states:

`CLOSED / ARCHIVED / WITHDRAWN / INVALID / SCAM / SOURCE UNAVAILABLE`

Publication and verification are independent concepts. Publishing never grants strict verification.

## Strict Providia Verified contract

A cycle may become **strictly verified** only when:

1. it is in editorial review or re-verification;
2. the database-derived minimum consequential fact set is included in the requested verification set;
3. every requested required fact has current `supported` evidence;
4. that evidence has been editorially reviewed and marked `verified` through the controlled write path;
5. the supporting source is active Tier 1 or Tier 2;
6. the evidence references an immutable, available source observation;
7. after a material/critical change, the evidence uses the detected after-observation or an observation fetched at/after that change;
8. no unresolved/conflicting/withdrawn current evidence exists for a required fact;
9. an editorial actor reference is present;
10. the exact evidence IDs used are recorded in the append-only verification event;
11. the verified fact set is persisted on the current editorial projection for later source-health invalidation;
12. if evidence actually used to grant verification is later corrected, or new non-rejected conflicting/withdrawn/unresolved evidence appears for a verified fact, strict verification is immediately revoked and the cycle returns to `reverify_required`.

The minimum database-derived fact set always includes `status`, `deadline`, `funding`, `eligibility`, `requirements`, and `official_url`. It additionally includes `opens_on` and `application_url` when populated, plus any consequential fact already present as current evidence, including `language_requirements`. A caller may require more facts, but may not weaken this minimum.

Verification cannot be purchased, sponsored, inferred from publication, inferred from freshness alone, inferred merely from the existence of an official URL, restored by reusing pre-change evidence, granted without reviewer identity, granted by supplying an artificially small verification fact list, or survive a later correction/contradiction of its recorded evidence basis.

**Compatibility rule:** M3 does not silently reinterpret the existing UI `trust: "verified"` heuristic as strict M3 verification. Public badge migration requires an explicit later product/backfill gate.

## Consequential facts

M3 treats these as consequential by default:

- status/open/closed/suspension;
- opening date;
- deadline;
- funding/benefits;
- eligibility;
- requirements/documents;
- language requirements;
- application URL;
- official source URL.

Provider, programme kind, host country, levels, fields and destinations may also carry evidence. Unknown remains unknown. Missing evidence is not converted into a negative or positive claim.

## Persisted evidence model

### `opportunity_sources`
Durable source registry scoped to provider/programme/cycle, with normalized URL, immutable type/tier/official classification and mutable source-health timestamps/status. Scope consistency is enforced so a cycle-scoped source cannot be attached to a different programme/provider.

### `opportunity_source_snapshots`
Immutable **source observations**. Each fetch is retained even when its `content_hash` matches an earlier observation, because repeated unchanged checks are necessary to prove that evidence was re-checked after a later material change. `content_hash` identifies raw response content; structured extraction and its hash are stored separately.

### `opportunity_fact_evidence`
Append-only fact evidence: cycle, fact key/value, server-computed SHA-256 hash, source, source observation, evidence status, review state, verification timestamp and optional correction relationship. Verified evidence requires a supported status, source observation and editorial audit event. Correction chains may not fork.

### `opportunity_editorial_events`
Append-only transition/review/verification/correction history. Editorial events require a non-empty actor reference. Verification events record the exact fact-evidence IDs used.

### `opportunity_cycle_editorial_state`
Function-owned mutable projection of current editorial state, strict-verification flag, evidence density, last material change and `verified_fact_keys`. `service_role` may read this projection but cannot directly insert/update it.

### `opportunity_change_events`
Append-only structured detections with old/new values, source observations and server-derived materiality. Material changes must be created through the atomic M3 change function so re-verification invalidation cannot be bypassed.

### `opportunity_change_reviews`
Append-only review/resolution ledger for change events. Detection rows are never mutated to simulate review. Manual review appends history, while successful strict re-verification appends one terminal `resolved` row for covered material/critical changes.

## Evidence Density

Evidence Density is an internal quality metric: supported, reviewed Tier-1/Tier-2 coverage of the consequential facts required for a cycle. It is not a Google ranking metric and must not be presented as one.

A density score may guide editorial queues. It does not replace the strict verification gate.

## Change Intelligence

Deterministic fact comparison classifies changes as:

- `none`: no semantic value change;
- `minor`: non-consequential metadata change;
- `material`: deadline, funding, eligibility, requirements, language, portal/source, opening/status changes;
- `critical`: suspension/withdrawal/invalid/scam state.

Material or critical change:

1. appends a change event;
2. sets the cycle projection to `reverify_required`;
3. clears `strict_verified`;
4. sets the M2 cycle `verification_state = needs_review` and `change_state = review_required`;
5. appends a re-verification editorial event;
6. requires fresh reviewed evidence before strict verification can return;
7. records review/resolution as append-only `opportunity_change_reviews` rows.

A source **actually referenced by the latest strict verification event** leaving `active` also fails closed: the affected cycle transitions to `source_unavailable`. Incidental alternate evidence that was not used for the verification basis does not revoke verification merely because its source changes health. A source returning to `active` never auto-restores verification; normal editorial review and strict verification are required again.

A correction to an exact evidence ID used by the latest verification, or new non-rejected conflicting/withdrawn/unresolved evidence for a verified fact, immediately moves the cycle to `reverify_required`.

## Conflicts and corrections

Conflicting evidence remains explicit and blocks strict verification for the affected required fact. Corrections append new fact evidence and a correction/editorial event; historical evidence, source observations, changes, reviews and editorial events are immutable. No correction erases what Providia previously believed. Corrections to the recorded verification basis revoke current strict verification until the normal review gate succeeds again.

## M2 collector compatibility

The M2 collector refresh path predates strict M3 verification and rewrites `opportunity_cycles.verification_state` from legacy `lastVerified` freshness. M3 therefore owns a compatibility guard:

- cycles without an M3 projection continue using the legacy M2 projection;
- `strict_verified = true` remains `verification_state = verified` across collector refreshes;
- `reverify_required` remains `needs_review / review_required`;
- `source_unavailable`, `invalid` and `scam` remain protected exception states;
- direct attempts to set `verification_state = verified` without a strict M3 projection fail closed;
- leaving `VERIFIED/PUBLISHED/MONITORED` for `CLOSED/WITHDRAWN` clears both `strict_verified` and the stale M2 verified projection;
- recovering from `SOURCE_UNAVAILABLE` resets the M2 verification projection to fail-closed `unverified` until editorial review completes.

The collector remains the publication source of truth in M3; it cannot become the authority that grants or revokes strict M3 verification.

## Security boundary

M3 is server-only in this milestone:

- RLS enabled on every new public table;
- `public`, `anon` and `authenticated` table/schema privileges revoked;
- `service_role` receives only required table privileges plus `USAGE` on `private` so trusted private helpers can be resolved;
- strict current-state projection is function-owned, not directly service-role mutable;
- material-change insertion is function-owned so invalidation is atomic;
- reviewed fact evidence and editorial-event creation are function-owned;
- fact hashes are computed by PostgreSQL using SHA-256, not trusted from the caller;
- source identity/classification is immutable; source health changes are function-owned;
- snapshots, fact evidence, editorial events, change events and change reviews are append-only;
- provenance source/provider/programme/cycle scope is checked at the database boundary;
- helper functions use fixed `search_path = pg_catalog`, fully qualified table references and explicit execute grants;
- no new browser/client graph API is introduced.

## Compatibility invariants

M3 must not change or weaken:

- current public slugs, canonicals or redirects;
- reviewed JSON precedence over collector duplicates;
- collector cadence/publication source of truth;
- M2 Provider/Programme/Cycle IDs;
- current matching or eligibility behaviour;
- Paystack, refunds or Plus entitlements;
- user state or Vault ownership/privacy;
- sitemap, robots or indexing behaviour;
- current public badge meaning until explicit migration.

## Out of scope

- Control Room UI / M4;
- programme canonical and redirect migration / M5;
- Search Surface Compiler;
- explainable eligibility redesign;
- Funding Command Center;
- application-state normalization;
- provider accounts/claimed listings;
- full scam-intelligence network;
- branding or public UI redesign.

## Migration order after independent approval

1. Reverify production remains descended from M3 parent and expected M2 closure baseline.
2. Freeze exact reviewed M3 head and require green CI.
3. Apply, in order:
   - `0024_m3_editorial_provenance_core.sql`
   - `0025_m3_change_intelligence.sql`
   - `0026_m3_provenance_integrity_hardening.sql`
   - `0027_m3_preserve_verification_projection.sql`
   - `0028_m3_reverification_freshness.sql`
   - `0029_m3_mutation_and_scope_gates.sql`
   - `0030_m3_minimum_verification_fact_gate.sql`
   - `0031_m3_change_review_ledger.sql`
   - `0032_m3_audit_integrity_and_source_health.sql`
   - `0033_m3_fail_closed_required_facts_and_source_health.sql`
   - `0034_m3_projection_exit_consistency.sql`
   - `0035_m3_verification_basis_invalidation.sql`
4. Verify unique migration versions, tables, RLS, grants, append-only guards, helper privileges/search paths, non-verified initialization, cross-reference/scope integrity, server-computed hashes, reviewer identity, strict verification, minimum fact completeness, exact verification-basis invalidation, review-ledger integrity, source-health invalidation, server-derived materiality, freshness and collector/M3 projection ownership.
5. Backfill sources/snapshots/facts only through an independently reviewed backfill plan; **do not mark legacy `Verified` records strictly verified by default**.
6. Run Supabase security/performance advisers and classify the M3 delta against the captured pre-M3 baseline.
7. Verify M2 graph parity and public SEO compatibility.
8. Merge/deploy only after explicit authorization.

## M3 closure gate

Before production authorization, require:

- deterministic unit tests for source tiers, URL normalization, hashes, diffs, materiality, lifecycle transitions, evidence density and strict verification;
- published != verified test;
- unknown/missing evidence fails closed;
- material change -> reverify test;
- correction/history append-only contract test;
- repeated unchanged source observations remain timestamped/reviewable;
- append-only change-review/resolution ledger test;
- collector refresh cannot downgrade strict M3 verification test;
- pre-change/unavailable observation cannot satisfy re-verification test;
- direct strict-state/material-change/review-event bypasses blocked;
- provenance scope integrity enforced;
- fact hash integrity enforced server-side;
- editorial reviewer identity required;
- under-specified verification fact sets rejected, including consequential facts already known in evidence;
- source leaving `active` invalidates strict verification only when that source is part of the latest recorded verification basis;
- correcting a used evidence ID or introducing unresolved evidence on a verified fact revokes strict verification;
- stale M2 verification projection cleared when strict verification exits;
- SQL privilege/RLS/search-path review;
- migration dry-run on an isolated database or equivalent reviewed schema validation;
- typecheck, lint, build and Playwright green on the exact frozen head;
- exact diff review and independent adversarial review;
- zero unexplained M3 security-adviser regressions.
