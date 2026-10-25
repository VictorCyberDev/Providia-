# Institutional distribution: partner targeting and outreach (M24)

Providia reaches institutions by being useful to them first: a verified opportunity feed, a funding summary, a readiness checklist, learning roadmaps (see `docs/WIDGETS.md`). This document covers how partners are chosen, how outreach is drafted, approved and (optionally) sent, and what the database refuses no matter who asks.

Code: `src/domain/partners/outreach.ts` (rules and content), `src/lib/partners/{outreach,catalogue-facts,rpc,http}.ts`, `src/app/api/partners/admin/outreach/route.ts`, migration `0078`. Tests: `tests/sql/partners-outreach.sql`, `tests/unit/partners-outreach.spec.ts`.

It EXTENDS the existing growth tables `growth_partners` and `growth_outreach` (migration 0067); there is no second partner or outreach table.

## Who may be approached: verified providers only

A partner is a provider from the source network (`opportunity_providers`, `docs/SOURCE_NETWORK.md`). `growth_partners.provider_id` links it (one partner per provider). Outreach may be addressed only to a `provider_contacts` row that satisfies ALL of:

1. the provider has at least one domain with `verification_state = 'verified'` (an editorial decision with an actor and a basis; this workstream never sets it);
2. the contact belongs to that provider and its `purpose` is `partnership` (its recorded origin is already constrained by 0040: the provider's own website with a URL, a provider submission, or editorial outreach; never a bought list, never an inferred address);
3. an email's host, or a form URL's host, equals a verified domain or is a true subdomain of it (`pa.org.evil.example`, `notpa.org` and `x@evil-pa.org` fail; a form must be https);
4. the contact kind fits the channel (email contact for email, form for form, phone for call);
5. nothing suppresses the provider, the domain or the contact, and the partner is outside the cool-down.

`partners_provider_blockers()` returns the first failing reason (`no_provider`, `provider_unverified`, `no_contact`, `contact_not_provider`, `contact_wrong_purpose`, `contact_channel_mismatch`, `contact_domain_unverified`, `partner_suppressed`, `cooldown_active`). `partners_eligible_targets()` lists providers that pass today and have nothing open. `outreachBlockers()` in TypeScript states the same rules and a test compares them.

## State controls (enforced by a trigger on `growth_outreach`)

| Control | How |
| --- | --- |
| One open outreach per partner and topic | partial unique index `(partner_id, topic) where status in ('planned','sent')`, plus a clear error `growth:outreach_already_open` |
| Cool-down | no new draft, approval or send for a partner within `partner_outreach_cooldown_days` (45) of the last send, whatever the topic |
| Suppression list | `partner_suppressions` by provider, domain or contact; nothing can be drafted, approved or sent to a suppressed target; a partner that declines is suppressed automatically |
| Human approval before send | leaving `planned` (to `sent`) needs `approval_state = 'approved'` for the EXACT text (`approved_hash = content_hash`, the sha256 of subject, a newline, body). Editing the text after approval silently withdraws the approval |
| The system only moves `planned -> sent` | any other exit is `bad_transition`; an internal rejection closes a draft with `no_response` and nothing sent |
| The growth operator cannot approve or send | the trigger refuses any change to the approval, dispatch or export columns when the writer is the `growth_owner` role, and refuses an unapproved `sent` status coming through `growth_api_record_outreach` (a previously accepted behaviour, see the note below) |

Note for the growth workstream: `tests/sql/growth-core.sql` used to record an outreach as `sent` through the operator verb. That is exactly what this control forbids, so the test now plans the outreach and asserts that recording an unapproved send is refused (`growth:outreach_not_approved`, HTTP 422). The operator can still plan outreach and keep notes.

## Utility-led content

`composeOutreach(utility, facts)` writes the message from real facts: the honest count of the provider's verified open listings in the catalogue (attributed only by permanent provider identity, never by name), when they were last checked, and the widget embed code. The opening paragraph offers something usable (a feed, a widget, a checklist, a roadmap); `leadsWithUtility()` and tests reject "partner with us"-style openers. It states only what is true (free, no account, no cookies, read only, a "Powered by Providia" link, framing can be limited), asks for nothing, and tells the reader that replying "no" ends contact. When Providia lists nothing from the provider it says so and offers only the general utility. No statistics, no "trusted by", no claimed relationship.

## Sending: dry run, export, or the existing email infrastructure

`POST /api/partners/admin/outreach` (admin only, via `ADMIN_EMAILS`):

| Action | Effect |
| --- | --- |
| `draft { providerId, utility }` | draft for an ELIGIBLE provider; returns the text and its `contentHash` |
| `approve { id, contentHash }` | a person approves exactly that text; a different hash is refused (`content_changed`) |
| `reject { id }` | closes the draft; nothing sent |
| `dispatch { id, mode }` | `dry_run` (default): shows what would go where, changes nothing. `export`: returns the approved bundle for a person to send by hand and records only an export timestamp. `email`: live send through `src/lib/notify.ts` (Brevo or Resend), only when `PARTNER_OUTREACH_SEND=1` |
| `confirm_sent { id }` | a person confirms they sent an exported message (the database still needs the approval intact) |
| `suppress { scope, value, reason }` | never contact again |

A live send runs: SQL pre-flight (`partners_send_preflight`: approved for the exact text and every blocker clear; the recipient address is only revealed when it passes) -> the hash is re-derived in TypeScript -> email -> only then recorded as sent. If the email fails nothing is recorded as sent. `tests/unit/partners-outreach.spec.ts` enumerates 360 combinations of approval, edit state, send state, target state, mode and live switch and asserts the mailer runs in exactly one of them.

## What is NOT done

* No admin screens; the queue is API-only (`GET /api/partners/admin/outreach` returns targets and the queue).
* No inbound reply handling: replies, agreements and declines are recorded by a person (or the growth operator, which can set `replied`/`declined` on an already-sent row; a decline suppresses automatically).
* Provider contacts and verified domains must already exist (source-network workstream). With none, there are no eligible targets and nothing can be drafted. That is the intended safe default.
* Live email needs the sender domain and API key already used by `src/lib/notify.ts`; it was not exercised against a real mail provider here (the mailer is injected in tests).
