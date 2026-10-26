# Lead qualification, outreach drafting and the owner briefing

Admin pages: `/admin/leads` and `/admin/briefing`. Migration `0114_lead_qualification.sql`. Everything here is draft-only: the assistant never sends.

## The rule

A provider is drafted for only when it is a **qualified lead**. Existing as a university or foundation is not enough. Qualification (`src/domain/leads/qualification.ts`, pure and deterministic) needs ALL of:

| Gate | What it checks |
| --- | --- |
| reachable | an official partnership contact that passes every existing outreach rule (verified domain, recorded origin, not suppressed) |
| inventory | Providia lists at least one verified, open opportunity from the provider |
| audience | at least one of them is open to Nigerian applicants |
| relationship | nothing already open, not suppressed, no decline in the last 180 days |
| offer | a concrete utility the facts support (verified feed, readiness resources, funding summary) |
| value | an evidence score of at least 55 out of 100 |

The score is made of visible parts: inventory depth, audience fit, how recently facts were checked, how many applicants on Providia looked at, saved or started applications to its programmes, how long the provider has run these programmes, whether a deadline is near, and prior positive contact. A measure below the privacy floor of 5 is **unknown**, earns nothing, and is listed as a question. Nothing is guessed.

Results: `qualified`, `needs_research` (usually no official contact yet), `not_now` (wait, or evidence too thin), `not_a_fit` (nothing real to offer, not our audience, or they declined).

## What the dossier contains

Evidence with its source, every check with points and a note, the questions that remain, the **offer**, and the **conversion plan**: the goal, the single ask, what success looks like, why this provider, one follow-up after 10 days at most, and when we stop. A person reviewing a draft sees all of it next to the text.

## What the database refuses (not just the app)

- A draft, approval or send of outreach content needs the provider's latest dossier to be qualified and under 14 days old (`growth_outreach_dossier_gate`).
- A dossier cannot be marked qualified without an offer, a plan, at least three evidence items, a score of 55 or more, and a contact that passes every outreach rule at that moment.
- Dossiers are append-only. A new assessment supersedes the old one; a later "not qualified" blocks approval of a draft made earlier.
- The old drafting route no longer drafts. The setting `outreach_requires_dossier` (default on) exists only so older SQL tests run without a dossier.
- Approval, export and sending are unchanged: a person approves the exact text, and sending is a dry run or an export for you to send by hand unless live sending is switched on.

## Getting leads

Production has no contact or domain records yet, and the source-network tables arrive with the migrations. Until a provider's official domain is verified and a partnership contact recorded, it comes out as `needs research`. That list is your to-do list: open the lead, use "Record the official contact you found" (only details published on the provider's own website; verification carries your name and your stated basis), and it is assessed again.

## Outcomes and the log

After you send, record how it went: replied, agreed, declined or no response. A decline suppresses the provider. The outreach log shows who was contacted, what was offered, status, and follow-ups that are due.

## Briefing (`/admin/briefing` and email)

Three tiers so you are not crowded:

- **Needs you now**: critical control-room tiles, or platform/billing unreadable. At most 5, emailed once per day per problem.
- **Today**: decisions waiting (drafts to approve, approved but unsent, follow-ups due, qualified leads with no draft, replies) and items to watch. At most 8, with a count of the rest.
- **On demand**: everything else stays in its own page.

It also shows what people did in the last 7 days: most visited pages and most used actions, in visitor-days (one person on one day counts once), groups under 5 hidden.

Jobs (`/api/cron/briefing/daily` 07:35 UTC and `/api/cron/briefing/urgent` hourly, scheduled in 0114 through the same `private.call_collector` and `CRON_SECRET` as the collector jobs) send **nothing** unless `BRIEFING_SEND=1` and `OWNER_EMAIL` are set. Without them they record a dry run so you can see what would have been sent.

## Not covered here

- The assistant does not search the web for contacts. A person records them.
- Leads are providers in the source network. Communities and campus ambassadors are separate workstreams (`docs/REFERRALS.md`, ambassador program).
- Demand is measured from page views, saves and application starts on the provider's programme pages. It is a signal, not proof of conversion.

Tests: `tests/unit/leads-qualification.spec.ts`, `tests/sql/leads-qualification.sql`, `tests/leads-admin.spec.ts`.
