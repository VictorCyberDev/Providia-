# Providia production growth recovery — 5 November 2026

**Controlled production commissioning: all five daily objectives verified.** Run `db0e0ee9-dfac-472a-92e3-7e1bb29b8485` completed at **09:06 WAT**, with persisted stages `sense, score, decide, create, distribute, learn, verify` and `all_verified=true`. This verifies the current-day controlled execution; it is not a claim that future unattended research runs or acquisition targets have already succeeded.

## Verified root cause and execution map

The apparent stall was a missing operator handoff, not a demonstrated timeout inside `sense`. Production code at `dd2ea75b25c8c220bacf03af38cc608f5246cc74` explicitly ends `/api/cron/growth/sense` after sensing and checkpointing. It documents that deciding, creating and distributing are the external operator's responsibility. The separate score route computes scores but never checkpoints the sensing run. Database cron executions succeeded at 03:40/03:55 UTC; the two active demand objects were actually scored at 03:55:02/03:55:03 UTC. There was no code chaining the remaining stages and no worker lease. The former recovery automation's own report confirmed no writes. Its scheduler success status described the invocation, not business success.

| Initiator | Executor and work | Durable state / authority |
|---|---|---|
| Existing pg_cron 04:40 WAT | Vercel `growth/sense`, internal aggregates and external adapters | `growth_signals`, demand observations, `daily.<yesterday>` checkpoint; existing vault-backed collector authentication |
| Existing pg_cron 04:55 WAT | Vercel `growth/score`, existing explainable scorer | `growth_demand_objects.priority_score`, breakdown and scored_at |
| Existing daily ChatGPT worker | Connected tools research and execute the five lanes; repaired operator RPCs validate progression | Existing `tracker:<Lagos date>` run, cursor, lease, stage evidence and `growth_run_artifacts` |
| Existing hourly ChatGPT worker | Same operator contracts; resumes only missing work independently of sensing-run completion | Same date/run/lease and evidence ledger; no additional schedule |
| Runtime opportunity rendering | `src/data/runtime.ts` reads `collected_opportunities.record`; domain trigger synchronizes canonical graph | Collector record **and** opportunity-cycle/editorial evidence; changing the cycle alone is insufficient |
| Runtime SEO rendering | Existing `growth_tracker_publish_seo` / `authority_persist_asset` and dynamic newsroom route | Asset, published version, claims, fact references, official sources; source renderer uses source **ref**, not url |
| Review and conversion | Existing prospect CRM and experiment ledger | Unsent `ready_for_review` records; independent HTTP evidence; deterministic session measurement |

Public users cannot execute the repair functions. New recovery RPCs use SECURITY INVOKER with service_role-only execution. The existing restricted aggregate snapshot retains its SECURITY DEFINER boundary. No credentials were retrieved. Commercial/ambassador sending still requires explicit owner approval.

## Repairs deployed

Supabase project `lspjcibznfeqvwoqpquz`, migration **`20261105080134_growth_recovery_commissioning`**, successfully applied to production.

- Added date-scoped claim/renewal, row/advisory locking, ten-minute leases and stale-owner rejection in the existing run cursor.
- Added evidence-gated ordered advancement, durable sanitized operation errors, bounded retry/backoff and terminal blocked/failed operation states. New work can continue in independent lanes.
- Added a fenced executor around the existing SEO and prospect ingestion functions. Same-content SEO replays preserve publication timestamps and versions; prospect history is protected and the commercial quota is capped at five.
- Replaced count-only completion with canonical record checks, all three regions, published versions, official sources, real public-GET attestations and version IDs. Decisions alone no longer qualify as executed conversion interventions.
- Corrected growth snapshots to count active, successful, paid, applied, non-refunded Paystack terms separately from trial/admin access. Historical paid baseline is reconstructed from payment dates and the old access baseline is retained as evidence.
- Added `growth_recovery_measure` for distinct sessions viewing a guide and subsequently entering signup.
- Both existing automations now use the same repaired contracts, date, lease and explicit failure protocol.

No Next.js source, payment logic, subscription entitlement, user account, secret, RLS policy, new table, service or schedule was changed. The existing Vercel application deployment remains `dpl_14pmSyu4i9wxEsiPLiYGKxFGL9aj`. The deployed repair is a database release; no Vercel rebuild was required or charged by this work.

Source reconciliation is saved on [recovery/growth-20261105](https://github.com/VictorCyberDev/Providia-/tree/recovery/growth-20261105). Its `vercel.json` retains the existing cron and disables automatic deployment for that exact review branch to protect the build budget. Production branch configuration is unchanged. The migration filename matches the version recorded by Supabase; do not apply it a second time to this already-migrated production project.

## Five-lane acceptance ledger

All dates below are 5 November 2026, Africa/Lagos. Machine evidence with source URLs, timestamps, IDs and response hashes is in `acceptance.json` and `public-smoke.json` beside this report.

| Lane | Verified / required | Canonical record / result |
|---|---|---|
| Scholarship | 1 / 1 public | `cycle:the-cannes-lions-2027-scholarship`; strict verification 08:39:41 WAT, evidence density 1, nine reviewed consequential facts; public check 08:48:12 WAT |
| Africa SEO | 1 / 1 public | `348863da-e2fc-4348-89b4-315ae6bf91d0`; published version `8d581677-bb49-4311-acf3-34937db83f09` |
| Europe SEO | 1 / 1 public | `3164db69-5c65-4f2e-87b0-c24351aed174`; published version `5b34e5b6-5abb-4e7a-bbf0-2c3e07da546b` |
| Americas SEO | 1 / 1 public | `0205f2c2-fa68-46d5-82c0-0042c7129739`; published version `f45048f4-be17-448d-b45d-62f08cb4d778` |
| Commercial | Exactly 5 / 5 database-only, ready for review | Five distinct researched organisations; all drafts unsent |
| Ambassador | 1 / 1 database-only, ready for review | Christian Kumar Chambers-Gray / Christian Chambers, Students' Union UCL, `759be7b9-fe3a-4dc0-a0f1-1fcd899e2479` |
| Conversion | 1 / 1 live and measurement-ready | `27349f69-156a-42c0-9e00-824a3e4deba4`, early contextual free-account entry in three guides |

Public URLs:

- [Cannes Lions opportunity](https://providia.app/opportunities/the-cannes-lions-2027-scholarship) — [official source](https://www.canneslions.com/impact/lions-scholarship).
- [Africa: CRASSH preparation checklist](https://providia.app/newsroom/crassh-global-south-fellowship-2028-african-researchers) — [official source](https://www.crassh.cam.ac.uk/research/fellowships/global-south-fellowships/).
- [Europe: Cannes eligibility and deadline](https://providia.app/newsroom/cannes-lions-scholarship-2027-eligibility-deadline-guide) — official source above.
- [Americas: Toyota partner/document checklist](https://providia.app/newsroom/toyota-scholarship-2026-us-partner-verification-checklist) — [official source](https://scholarshipamerica.org/scholarship/toyotamle/).

The actual public records were corrected as well: Cannes is not restricted to postgraduate applicants, has a French destination and precise 00:01 GMT closing time; CRASSH now states its employment/PhD/theme/document restrictions and exclusions; Toyota now has the official partner-list source and structured eligibility so the runtime publishes the matching programme page. CRASSH was not falsely promoted to strict verification for this quota.

The morning automation concurrently produced three additional, unlinked regional assets before coordination was repaired. Those different topics were preserved, not deleted or counted as the commissioned three. Their existence is not additional acquisition success. Future workers claim the shared run before writing.

## Outreach review locations

| Organisation / primary route | Prospect ID |
|---|---|
| Education Matters — Rebecca Zeigler Mano / institutional programme route | `7689d1bc-39a8-4121-a541-d3315aec5345` |
| Ashesi University Foundation — published Strategic Partnerships route | `4a3fea37-351b-4ee9-ab17-4cabe254937f` |
| College Possible Minnesota — Megan Mattson, Director of Institutional Engagement | `6e45f7a7-581a-4357-aacd-1e3b0a606a74` |
| Pathways to Education Canada — published Corporate Partnerships route | `9359b358-56e0-48ba-ba63-eb8791ef5607` |
| The Sutton Trust — public institutional programme-routing contact | `cc5d66a5-7070-4742-bffe-7516847b4dfc` |

Open [the prospect review queue](https://providia.app/admin/growth/prospects), or append each ID to `/admin/growth/prospects/`. All six commercial/ambassador records are `ready_for_review`; zero sent/contacted prospect events exist. No sending tool was invoked. Budget, interest, procurement authority and acceptance likelihood remain unknown. Institutional contacts are explicitly labelled rather than invented named decision-makers.

## Business truth and conversion measurement

| Metric | Authoritative observation |
|---|---:|
| Registered accounts / profiles | 244 / 244 |
| Activated within first seven days | 7 |
| Any application, course enrolment or active career goal | 13 |
| Plus-labelled profiles | 5: four trial-labelled, one admin-labelled |
| Currently active access profiles | 3: two trials, one admin grant |
| Verified successful payments / active paid terms | 1 / 1 |
| Recorded successful revenue | NGN 550,000 minor units = ₦5,500 |
| New registrations, trailing 3 / 7 days | 1 / 7 |
| New paid terms since campaign start | 0 |

Activation follows the existing lifecycle implementation: earliest application, course enrolment or unarchived career goal within seven days of account creation. It is not merely an onboarding click. The campaign target remains 12,000 registrations and 2,000 paid subscriptions, not achieved results. Current acquisition pace remains far below target.

Pricing API confirms NGN 550,000 monthly minor units and Paystack one-time terms in the sampled NG market. The price book has one enabled wildcard NGN offering; the listed USD/GBP/EUR/CAD/AUD/INR/GHS/KES rows are disabled. No different enabled country-specific price was established.

The intervention places a free-account preparation link early in each guide, in addition to the existing bottom CTA. Before publication, the seven-day analytics read showed 707 page views, 147 **daily rotating visitor hashes** (not unique people across seven days), and one newsroom view. The new guide routes had no prior exposure; their baseline rate is null. Production measurement currently returns **0 guide sessions, 0 subsequent signup sessions, rate null**. No uplift, new registration, payment or causal effect is attributed to this release.

Measurement: `select growth_recovery_measure('db0e0ee9-dfac-472a-92e3-7e1bb29b8485');`. It joins guide views to later signup views by existing session_id, so it does not depend on UTM capture during client-side navigation. Review on **12 November, 08:00 WAT** or after sufficient exposure. Guardrails and rollback are in the experiment ledger: remove the early-registration block if the path/accessibility regresses; never gate the official application behind payment.

## Validation and scheduled operation

- **19 local PostgreSQL checks passed**, including all seven stages, missing-evidence rejection, exclusive claim, interruption/takeover, stale-worker fencing, transient/permanent failures, bounded retries, completion idempotency, measurement mathematics and paid-vs-access metrics. Fixtures contain no production users. Install/run with `npm ci --prefix tests/growth-recovery && npm test --prefix tests/growth-recovery`.
- **19/19 production HTTP checks passed**: home, discovery, three opportunity routes, three guide pages and their canonical/source/CTA links, signup/email/login, pricing, ambassador page, health/pricing APIs, admin redirect and protected growth APIs. Signed-in account operations and real payments were not exercised.
- Production replay of each SEO executor returned `replayed=true`, retaining version 1 and publication times. A second recovery returned `already_verified`, with unchanged **11 linked artifacts, six prospects, three content versions**.
- Running the saved hourly prompt inline with a different owner returned `worker_active` while commissioning held the lease. This tested coordination without a second write cycle. It was an inline immediate run, not evidence of a future background dispatch.
- service_role can read the evidence gate; anon/authenticated cannot execute any of the eight recovery/completion/snapshot RPCs. Post-release advisors found no recovery-function findings; existing unrelated notices remain outside this release.

Existing schedules are enabled: daily nominal **08:00 WAT, next 6 November**; hourly at minute 00, next nominal **10:00 WAT, 5 November** at the time of handover. The daily task remains the scheduler's `flexible_schedule` mode, and the connector returns `next_run_time=null`; exact dispatch timing cannot be independently promised. The saved prompt, shared lease, repaired functions and successful controlled replay are verified. The next unattended future invocation has not yet been observed.

Historical `daily.2026-11-03` and `daily.2026-11-04` sensing runs are paused with explicit operator-handoff links, preserving their sense checkpoints. November 2 remains paused with its earlier recovery-required evidence. They were not falsely marked completed or retroactively counted as today's outputs.

**Remaining restricted action:** owner approval is required before any commercial or ambassador outreach is sent. There is no remaining permission requirement for the verified current-day production operations.
