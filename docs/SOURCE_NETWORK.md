# Source network, safe rechecking and recovery (M12 + M27)

Goal: Providia can say what it knows, why, where it came from, when it was last checked, what changed and whether the source is healthy. It can recheck a known source, detect change, keep the evidence and recover, without silently corrupting canonical truth.

## Four things that are never mixed up

| Thing | Where it lives | Who may change it |
| --- | --- | --- |
| Observation: what a page said when fetched | `opportunity_source_snapshots` (M3, append-only), `source_snapshot_facts` (0041, append-only) | the recheck wrapper |
| Evidence: an observation an editor reviewed | `opportunity_fact_evidence` (M3) | editors, through `private.m3_record_fact_evidence` only |
| Change: a difference between observations, or between an observation and what Providia states | `opportunity_change_events` (M3), `source_events` (0041) | the recheck wrapper |
| Truth: canonical cycle facts and strict verification | `opportunity_cycles`, `opportunity_cycle_editorial_state` | editors, through the M3 strict gate |

Automation here produces observations, changes, fact-level review flags and health. It never verifies a cycle, never writes fact evidence, never edits a cycle fact. A test asserts this both in SQL (`tests/sql/source-recheck.sql`) and by inspecting the migration text (`tests/unit/source-migrations.spec.ts`).

## Architecture

```
cron recheck (every 15 min, pg_cron -> /api/cron/recheck)
  src/lib/collector/observe.ts  recheckBatch        picks known live cycles, nearest deadline first
    src/lib/sources/recheck.ts  recheckSource       context -> authority check -> safeFetch -> plan -> ONE rpc
      public.source_recheck_context   (0042)        read: canonical facts, strict-verification basis, health,
                                                    last-known-good facts, verified provider domains
      src/lib/sources/safe-fetch.ts                 SSRF-safe fetch (below)
      src/domain/sources/facts.ts                   deterministic fact extraction + fingerprints
      src/domain/sources/change.ts                  previous vs current -> typed change events
      src/domain/sources/health.ts                  health / recovery state machine
      public.source_record_recheck    (0042)        write: one observation, atomically, wraps m3_observe_source
    public.source_mark_expired        (0042)        sources of cycles no longer live -> expired
explain
  src/lib/sources/provenance-server.ts loadCycleProvenance(cycleId)  -> src/domain/sources/provenance.ts explainProvenance
```

Only the `official_url` stored on a live cycle is fetched. A URL found inside a fetched page is never fetched by this pipeline. When a provider has verified domains (`provider_domains`), the recheck host and the final host after any redirect must sit under one of them.

## Canonical source model (M12)

- Source: `opportunity_sources` (M3). URL, normalized URL, source type and tier, official flag, status, first seen, last checked, last available. Identity and classification are immutable in M3.
- Snapshot: content hash, HTTP status, availability, extractor version, structured payload (observed facts summary, ambiguous facts, redirect count, fact-set fingerprint).
- Observed facts: `source_snapshot_facts`, one row per (snapshot, fact key) with a per-fact fingerprint (sha256 of `{key,value}`), the method (`keyword_date`, `phrase`, `link`) and a short snippet.
- Fingerprints: content fingerprint (page text, whitespace and case insensitive) and fact fingerprint. A page that changes wording but not facts is `no_meaningful_change`.
- Health: `source_health`, one row per source: state, consecutive failures, last success and failure, last HTTP status, last-known-good snapshot, stale-since, redirect scope, final URL.
- Provider network (0040): `provider_domains` (verification is editorial, needs actor and basis, one verified owner per domain), `provider_contacts` (only with a recorded legitimate origin; no bought lists), `source_ownership` (`owner` requires the source host to sit under a verified provider domain), `source_programme_roles` (administrator, funder, host, partner), `source_corrections`, `source_audit_log`.
- Correction workflow (0043): a provider or third party submits a claim; it changes nothing. An editor moves it `submitted -> under_review -> accepted | rejected | withdrawn`. Accepting does not edit the fact: it opens a review flag on that one fact so an editor records evidence through the M3 gate. Rejecting leaves everything as it was.

## Fetcher security (`src/lib/sources/safe-fetch.ts`, `ip-policy.ts`)

Used for rechecks and, with two documented compatibility options, for the collector's `fetchPage`.

| Threat | Defence | Test |
| --- | --- | --- |
| Non-web protocols, credentials, odd ports | https only (http only when a caller opts in), no userinfo, default port only | `URL validation` |
| IP literals in any notation (decimal, hex, octal, short forms, bracketed IPv6, IPv4-mapped) | refused before DNS | `IP literals in every notation` |
| Internal names (`localhost`, `.local`, `.internal`, `.corp`, `.lan`, `.test` ...) | refused before DNS | `internal and reserved names` |
| Hostname that resolves to a private address | every A and AAAA answer must be public; one private answer rejects the host | `every resolved address must be public` |
| Cloud metadata `169.254.169.254` | link-local blocked (v4 and as embedded v4 in mapped, NAT64, 6to4 forms) | `IP policy` table |
| DNS rebinding | the connection goes to the validated address (`transport` receives the IP, never the name); TLS name and Host stay the hostname; no second lookup, also not on retry | `DNS rebinding`, `real transport` |
| Redirect into private space | every hop is parsed, validated and resolved again | `redirect into private space` |
| Redirect loops and chains | limit 5, loop detection | `loops and limits` |
| Huge bodies | cap enforced while streaming and from Content-Length; truncation only when a caller asks | `body size cap` |
| Slowloris and hung connections | one deadline across DNS, all hops, retries and the body read; request aborted | `slow body`, `never answers` |
| Wrong content types, zip bombs | allowlist (html, xhtml, xml, text/plain), `Accept-Encoding: identity`, error pages are never read | `content types` |
| Retry storms | one retry for network errors and 429/502/503/504 only, Retry-After capped at 2 s, policy rejections never retried | `bounded retries` |

`fetchPage` (collector discovery) now goes through `safeFetch` with `allowHttp` (public plain-http pages only, port 80), `truncate` (keeps the first 1.5 MB as before) and the old content-type rule (html, xml, RSS/Atom, text). Rechecks use https only and never truncate: a partial page must not be fingerprinted as the whole.

## Fact extraction (deterministic)

Facts: `deadline`, `opens_on`, `status` (`open` or `closed`), `application_url`. A keyword must precede a complete date; written dates, ISO and unambiguous numeric dates are read, `03/04/2026` is not (unknown stays unknown). Two different deadlines, both open and closed wording, or two different apply links make that fact ambiguous (no value, no comparison). Negations (`will be closed`, `not`, `no longer`) are respected. Navigation, header, footer and forms are ignored for links.

## Change detection and fact-level invalidation

`detectChanges(previous = last-known-good facts, current, canonical, verifiedFactKeys)` returns typed changes. Each kind has an explicit rule in `INVALIDATION_RULES` naming the only fact it puts under review:

| Kind | Materiality | Reviews |
| --- | --- | --- |
| `deadline_changed`, `deadline_mismatch` | material | `deadline` |
| `opens_on_changed`, `opens_on_mismatch` | material | `opens_on` |
| `closed`, `reopened`, `status_mismatch` | material | `status` |
| `application_url_changed`, `_mismatch`, `_removed` | material | `application_url` |
| `fact_unobserved` (page stopped stating a fact) | minor | nothing |

`*_mismatch` compares the first observation of a fact from a source with what Providia states, only where Providia states something. Later checks compare with the previous observation.

In the database (`source_record_recheck`): every change becomes an immutable change event. Strict verification is demoted, through `private.m3_record_change`, only when the changed fact is part of the cycle's verified basis (`verified_fact_keys`). Any other material change opens a fact-level flag (`source_fact_flags`) and leaves all other facts and the verification alone. Flags are cleared only by an editor with a note (`source_clear_fact_flag`). Recovery of a source clears nothing.

## Health and recovery

States: `healthy`, `degraded` (1 or 2 consecutive failures), `unavailable` (3 or more, matches 0037), `restored` (first good check after unavailable), `redirected`, `replaced`, `expired`.

- A failing source stores no facts and never moves the last-known-good pointer. Snapshots, facts and evidence stay.
- Redirect to another site: not read, counted as a failed observation, M3 source marked `redirected` (M3 invalidates strict verification itself when a basis source stops being active). Same-site permanent redirect: `replaced` (facts read; a replacement source needs editorial review, the old source is not silently retired). Same-site temporary: `redirected` (facts read).
- A page of an unsupported type or over the size cap is skipped: health is left alone, because our policy refusing a page is not evidence the source is down.
- `restored` and `healthy` never restore strict verification. That stays an editorial decision.
- The app proposes the state; the database refuses a state its own counters do not support (`degraded` needs 1-2 failures, `unavailable` needs 3, `restored` needs a previous unavailable/expired, `replaced` needs a permanent same-site redirect, `expired` is set only by `source_mark_expired`).

Events (`source_events`): `degraded`, `source_unavailable`, `source_restored`, `redirected`, `replaced`, `expired`, `material_change`, `no_meaningful_change`. Health events fire once per transition. `public.source_change_log` (0044) unions fact changes and source events into one timeline per cycle.

## Provenance explainer

`loadCycleProvenance(cycleId)` returns, per fact: `value` (what Providia states), `state` (`verified`, `reviewed_unverified`, `observed_only`, `needs_review`, `conflicting`, `unknown`), `sources[]` (url, tier, official, role evidence or observed, stated value and time, last checked, health, agrees with canonical), `lastChecked`, `changed` (last material change with old and new value), `sourceHealth` (worst of its sources), `stale`, `openFlags`, `explanation[]` (plain sentences). Rules: an open flag outranks everything; `verified` needs both the strict basis and verified evidence; observed facts are never shown as verified; a missing row is unknown, never a default.

## What is deliberately not done

- Nothing is written to `opportunity_fact_evidence` automatically. Observed facts are observations; promoting one to evidence is an editorial act through the M3 gate. Existing cycles are not backfilled.
- No UI. `loadCycleProvenance` returns the data; a reviewer or public "where does this come from" surface still needs building (see `docs/integration/sources.md`).
- Funding, eligibility and requirements are not extracted: no reliable deterministic rule exists, so they stay unknown rather than guessed.
- Replacement sources for `replaced` are not created automatically.
- Provider domain verification, ownership and contacts have SQL functions and tests but no editorial UI or API route yet.
- Soft-404 detection is not attempted (a 200 page with an error message is read as a page).
- The default `nodeTransport` is tested against a local HTTP server (pinning, Host header, abort) but not against live TLS; certificate checking relies on Node using `servername`.
- Migrations are written and rehearsed on a scratch database; they are not applied to production by this change.
