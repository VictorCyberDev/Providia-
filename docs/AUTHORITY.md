# Authority Compiler (M20)

Authority here is built on **proprietary utility**, not on volume. Providia publishes a page only when it can put something on it that a
search result cannot: its verified opportunity inventory, deadlines, source provenance, recorded changes, and its authored career
framework, courses, paths and simulations. Generic prose does not qualify, and nothing is published without a trace to a source record.

| Part | Where |
| --- | --- |
| Model (facts, segments, blocks, drafts) | `src/domain/authority/types.ts` |
| Fact snapshots (the only things an asset may be built from) | `src/domain/authority/facts.ts` |
| Planner: create / update / skip | `src/domain/authority/plan.ts` |
| Utility gate | `src/domain/authority/utility.ts` |
| Claim-trace validator | `src/domain/authority/trace.ts`, `tokens.ts` |
| Freshness policy | `src/domain/authority/freshness.ts` |
| AI wording polish (provider interface) | `src/domain/authority/polish.ts` |
| Persistence payload, sources, content hash | `src/domain/authority/assemble.ts` |
| Storage (extends the M18 `growth_content_*` tables) | migration `0070`, `src/lib/authority/store.ts` |
| Daily compile and freshness jobs | `src/lib/authority/compile-day.ts`, `freshness-job.ts`, `src/app/api/cron/authority/[job]/route.ts` |

## The model

An asset is a `AssetDraft`: a headline, a summary, structured **blocks** and the **facts** it was built from.

* A **fact** (`FactSnapshot`) is a record someone actually made: a per-field verification check on a listing (only `confirmed` checks with a
  date), a recorded change (a `changed` check with a date), an authored framework skill or role, a course, a path, a simulation. It has a
  `ref`, a `value`, a plain `display`, a `checkedAt` and a **fingerprint** = hash(ref, value, checkedAt). A field that was not confirmed
  produces no fact, so no claim can rest on it ("unknown stays unknown": the page says "Not confirmed").
* Every piece of text is a **segment**: a `claim` (states something; must trace to facts) or a `label` (static compiler text such as a
  heading; must contain no number, date, amount, month or URL).
* A **block** is structured data: `opportunity_card`, `deadline_table`, `change_history`, `provenance`, `checklist`, `roadmap`,
  `skill_map`, `simulation_brief`, `inventory_insight`, `comparison` (utilities), plus `index` and `prose` (not utilities). Each row cites
  the facts its cells come from.

## Planner (`planAsset`)

Pure and deterministic. Input: the candidate draft and the existing assets. Output: `create | update | skip` with reasons.

1. Fails the utility gate or the trace validator: **skip** (`utility_gate_failed`, `claim_trace_failed@...`).
2. A canonical asset exists for this `(entityKey, topicKey)` (or slug):
   retired: **skip** (`canonical_retired`; the planner never resurrects what an editor retired);
   a fact it rests on changed, was added or removed: **update** (`facts_changed:<refs>`, ...);
   same facts: **skip** (`unchanged` / `canonical_exists_facts_unchanged`; never churn a page).
3. No canonical asset: a different page of the same kind with headline similarity >= 0.8 is keyword duplication: **skip**
   (`keyword_duplicate_of:<slug>`, `adds_no_unique_utility`). Otherwise **create**. A dated publication (`edition:<date>` entity: an
   edition, "closing soon" for a date) is unique by its date and that day's data, so it is exempt from the duplicate rule.

The database enforces one active canonical asset per `(entity_key, topic_key)` (unique partial index `authority_canonical_asset`).

## Utility gate

An asset passes only if at least one structured utility block has rows, those rows cite at least one fact that is not merely a demand
signal, and the cells are not empty. Prose alone never passes; a table of contents alone never passes; demand ("people ask about
this") alone never passes, because demand shows what people ask, not what Providia knows.

## Claim-trace validator (`validateAsset`)

Fails the asset when any of these hold (each is a violation code, all covered by `tests/unit/authority-trace.spec.ts`):

* `claim_untraced`: a claim with no trace; `trace_unknown_ref`: a trace to a fact the asset does not declare.
* `claim_token_unsupported`: a claim contains a number, date part, amount, currency symbol, month or URL that none of its traced facts
  contain (or that the compiler did not vouch for in `derived`, e.g. a day count). A claim cannot say more than its facts.
* `label_has_factual_token`: a label with any factual token.
* `row_untraced` / `row_token_unsupported`: a block row without facts, or a cell beyond its facts.
* `trace_unresolved`: with an optional resolver, a trace that does not resolve to a current source record.
* `no_facts`, `duplicate_segment_id`, `duplicate_fact_ref`, `bad_link`, `empty_segment`.

The same rules are backstopped in SQL: `authority_persist_asset` refuses a version with no blocks, no fact refs, an untraced claim, a trace to
an undeclared ref, or no grounding source (an opportunity cycle, an official URL or an internal page).

## Freshness

Every stored version records the fingerprint of every fact it rests on (`authority_fact_refs`). `assessFreshness` compares them with the live
facts: **needs_update** when a fact changed or no longer exists, **stale** when nothing changed but a fact was last checked longer ago
than the policy allows (30 days for listing facts, 120 for change records, 400 for curriculum), **fresh** otherwise. `needs_update`
assets are picked up by the next compile (the planner sees the changed fingerprint and plans an update). The freshness cron
(`/api/cron/authority/freshness`) reports them, and public pages show a "a fact on this page changed" note when a stored version is
`needs_update`. SQL twin: `authority_stale_assets(jsonb)`.

## AI wording polish

AI may only re-word already-traced text, behind the `WordingPolisher` interface. `polishAsset` (a) asks the polisher only about `claim`
segments (never labels, never row data), (b) accepts a rewrite only if its factual tokens are **exactly** the original's (nothing added,
changed or dropped), it has no hype/guarantee wording, no newline and bounded length, (c) never lets it touch traces or derived tokens,
and (d) re-runs the whole validator on the result and falls back to the unpolished asset if it fails. Tests use an injected fake. **No
production polisher is wired**: the compiler's own wording is already deterministic and traced.

## Honest limits

* The repository's real opportunity data records no `changed` check today, so there are no recorded-change items until the collector's
  re-check writes them. Tests use a clone of a real record with one check marked `changed`, named as a fixture.
* Only one course is authored in `content/courses` in this checkout (others are mid-authoring), so course-dependent blocks are sparse until
  they land; paths whose courses are unpublished list the step by its slug, with no course facts or link.
* A "newly checked" item is capped per day (10) and ranked by recency then deadline. A listing that falls out of the window, or whose
  facts changed so it no longer qualifies, is not unpublished: its page stays up, its stored fingerprints no longer match the live facts,
  and the freshness job and the page's own banner flag it `needs_update`. Retiring a page is an editorial act, not an automatic one.
* An item the planner would not give a page (keyword duplicate, canonical page under another slug, retired canonical page) is compiled
  out of the edition (`excluded_by_planner` in the compile report), so an edition never links to a page that does not exist.
* Wording is deterministic templates; there is no free-form generation.
* Career signals: Providia has no labour-market data. "Career" formats come only from the authored framework and say so on the page.
