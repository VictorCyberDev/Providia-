# Ambassador OS: architecture, commissioning and runbook

Status of this document: written alongside migration 0138. Section 7 says exactly what has and has not been verified against real services.

## 1. One system, two frontends

Providia (this repo, Supabase project `Providia`) is the **only authority** for identity, applications, approvals, referral attribution, missions, ranks, payments, commissions and email obligations.
The standalone site (`VictorCyberDev/Providia-ambassardor`, `providia-ambassador.vercel.app`) is a frontend. It signs people in with the same Supabase project and calls the HTTP API below with `Authorization: Bearer <access token>`. It owns no data. Its former Neon database is retired and kept only for reconciliation (section 5).

## 2. Compatibility matrix (what existed, what was reused, what was added)

| Capability | Main app before | Standalone before | Now |
| --- | --- | --- | --- |
| Identity | Supabase auth, verified email required to apply (`ambassador_apply_v3`) | none (name/email form) | one identity; standalone uses Supabase auth, API enforces verified email = application email |
| Application storage | `ambassadors` (0077, 0124, 0137) | Neon `ambassadors` | `ambassadors` only |
| Status graph | applied → approved/rejected, approved → active/paused, active → paused, paused → active/rejected (trigger-enforced) | pending/approved/rejected/suspended | unchanged; `ambassador_transition` now refuses same-status and requires a rejection reason |
| Owner notification on application | none | none | outbox row written by trigger in the same transaction |
| Applicant acknowledgement | none | none | same |
| Approval email | best effort, no retry, no provider id | none | outbox, retries, provider message id, delivery webhook |
| Owner confirmation of approval | none | none | outbox; waits for the ambassador mail, then reports its real state |
| Rejection / more information | none | none | outbox; `ambassador_info_requests` (no new status) |
| Admin review | list + approve | HTTP Basic shared password | `ApplicationReview` at `/admin/people/ambassadors/[id]` behind `ADMIN_EMAILS` + confirmed email |
| Referral identity | `referral_links.code`, canonical `/join/[code]`, `pv_ref` cookie on providia.app | own codes, cookie on the ambassador domain | main only; standalone `/r/[code]` redirects to `/join/[code]` |
| Signup / verification / activation | `handle_new_user`, `claim_referral`, `referral_evaluate` (antifraud, k-anonymity) | `POST /api/track/signup` fed by nothing | main only |
| Paystack | `/api/pay/webhook` re-verifies every transaction; `metadata.user_id` | own webhook expecting `metadata.provider_user_id` | main only. One contract: `metadata.user_id`. The standalone webhook is deleted |
| Commission | `commission_ledger` (rate from one env var, unversioned, no level gate) | own `commissions` (15 % + rank bonus + 3 % override) | `ambassador_commission_policies` (versioned, owner-approved) + `commission_ledger.policy_version` |
| Ranks | Starter, Builder, Operator, Campus Lead, Regional Lead (`ambassador_levels`) | bronze…platinum | main ladder only |
| Missions, campaigns, resources | present (0130–0136) | none | reused as is |
| Payout | `/api/admin/commissions` requires a payout reference (6–120 chars) | "mark paid" button | main only |

Multi-level override commission (the standalone 3 %) is **not** carried over: it was never approved and the standalone README itself flags the legal risk of recruitment-linked payments. It needs explicit business and legal approval before anyone builds it.

## 3. Email events

| Event | Recipient | Trigger (all in one DB transaction with the cause) | Key |
| --- | --- | --- | --- |
| New application | owner (`OWNER_EMAIL`, read at send time) | insert into `ambassadors` | `app-owner:<id>` |
| Application received | applicant | same | `app-ack:<id>` |
| Approved | ambassador | status → approved | `approved:<id>` |
| Approval complete | owner | same; deferred until the ambassador mail is terminal (max 30 min) | `approved-owner:<id>` |
| Rejected | applicant | status → rejected (reason included) | `rejected:<id>` |
| More information | applicant | `ambassador_info_request_create` | `info:<request>` |
| Applicant replied | owner | `ambassador_info_respond` | `info-response:<request>` |

States: `pending → processing → sent | retry_scheduled → … → permanently_failed`. `sent` means **the provider accepted** the message. `delivery_state` (`unknown, delayed, delivered, bounced, complained`) is a separate signal from the provider webhook. Backoff 1, 2, 4, 8, 16 minutes, capped at 6 h, ±20 %; 6 attempts. A permanently failed mail creates a `high` admin-queue item (`admin_actions`) and attempts an owner email. The admin can Resend from the review page.

Not implemented (no trigger point was safe to add without product decisions): first-mission, mission-verified, rank-advancement, commission-earned and payout-processed emails. The outbox accepts new event types by adding them to the migration check and `NOTIFICATION_EVENTS`.

## 4. API contract used by the standalone site

All `Authorization: Bearer`. CORS is allowed only for `AMBASSADOR_APP_ORIGINS` (default `https://providia-ambassador.vercel.app`), only for these paths, never with credentials.

```
GET   /api/partners/ambassadors                  own status, links, campaigns, resources, dashboard
POST  /api/partners/ambassadors                  apply (201 {status, created, reference})
PATCH /api/partners/ambassadors                  {status:"active"|"paused"}
GET/POST /api/partners/ambassadors/info          answer "more information" request
GET/POST /api/partners/ambassadors/program       missions, submit evidence
POST  /api/partners/ambassadors/links            tracked link (canonical URL is https://providia.app/join/<code>)
GET   /api/partners/admin/ambassadors            queue + program snapshot + notification health   (ADMIN_EMAILS)
GET   /api/partners/admin/ambassadors/[id]       full review record
POST  /api/partners/admin/ambassadors            transition | request_info | resend | campaign | resource | resource_decide
POST  /api/admin/ambassadors/[id]/program        review mission evidence
GET/POST /api/admin/commissions                  ledger, approve, mark paid with payout reference
POST  /api/webhooks/email/{resend|brevo}         delivery events (signed)
POST  /api/cron/partners/notifications           recovery worker (CRON_SECRET)
```

## 5. Reconciliation of the retired Neon database (read-only dry run, 2026-11-10)

Method: counts and one-way hashes only; nothing written; no personal data in this document.

* Neon holds 3 ambassadors (all `approved` by the old manual admin), 2 clicks, 1 signup, 2 payments, 2 `pending` commissions totalling ₦990 (sandbox-sized amounts).
* Identity: 2 of 3 emails have **no Providia account**; 1 has an account but no ambassador record in Supabase.
* Payments: both Neon payment references (`ref_first_1`, `ref_renew_2`) and the provider user id have **no counterpart** in Supabase `payments` (which holds one real payment). The commissions therefore reference payments that Providia cannot verify.
* Everything was created on the day the Neon project was provisioned and the data has the shape of test fixtures.

Decision (conservative, reversible): **migrate nothing automatically.** The Neon approvals were never reviewed by the Providia process and the commissions are unverifiable, so importing them would fabricate standing and earnings. The three people can apply through the real flow; the one with an account is a candidate for an invitation (`/api/admin/ambassadors/invite`). The Neon project is left untouched as evidence (it is the free tier; do not delete without the owner's say-so). Unknown stays unknown.

Production Supabase at the time of inspection: 2 ambassadors (both `active`), 1 approval invite (`sent`), 0 referral attributions, 0 `commission_ledger` rows, 1 payment, 249 profiles.

## 6. Commissioning checklist (needs the owner: these change production)

1. Review and merge the PRs. **Apply migration 0138** (Supabase SQL editor or `supabase db push`). It is additive. Note it replaces `ambassador_transition` (adds checks) and schedules `partners-notifications`.
2. Deploy providia.app (Vercel). `OWNER_EMAIL`, `RESEND_API_KEY`, `BREVO_API_KEY`, `CRON_SECRET`, `SUPABASE_SECRET_KEY` are already set in production; nothing else is required for the owner email or the approval email.
3. Optional but recommended: create a Resend webhook → `https://providia.app/api/webhooks/email/resend` (events `email.delivered`, `email.bounced`, `email.complained`, `email.delivery_delayed`) and set `RESEND_WEBHOOK_SECRET` in Vercel. Brevo: `BREVO_WEBHOOK_SECRET` (min 24 chars) as the Bearer token. Without these, mails reach `sent` (provider accepted) but never `delivered`.
4. Deploy the standalone site with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_PROVIDIA_URL`. If its domain changes, set `AMBASSADOR_APP_ORIGINS` on providia.app.
5. Supabase Auth: the "Magic link"/"Confirm signup" template must contain `{{ .Token }}` if people sign in with the emailed code.
6. Acceptance with real services (use your own test account; no charges needed): submit an application → you receive the owner email → open Review Application → approve → the test address receives the welcome email → sign in → activate → the dashboard loads. Then `select status, provider, delivery_state, attempt_count from ambassador_notifications order by seq desc limit 10`.
7. Commission: nothing is paid until you insert and approve a policy, e.g.
   `insert into ambassador_commission_policies (version,status,direct_rate_bps,approved_by,approved_at,approval_reference) values ('v1','approved',<bps>,'<you>',now(),'<sign-off reference>');`
   Get legal review of the programme terms first. Payouts stay manual with a real payout reference.

Rollback: the header of the migration lists the exact statements. Disable only the mail worker with `select cron.unschedule('partners-notifications')`; applications and approvals keep working and the rows wait in the outbox.

## 7. Verification status (honest)

Verified by running code:

* all 122 migrations apply to a fresh PostgreSQL 16, and every `tests/sql/*.sql` passes, including the new `ambassador-notifications.sql`;
* 25 unit tests (templates, retry policy, worker branches, webhook signatures, CORS, commission policy);
* 5 end-to-end tests of the real worker over the real SQL (application → owner + applicant mail → provider failure and retry → approval → ambassador + owner mail → double approval refused → activation → rejection with reason → information request → permanent failure, admin alert, resend). Mutation-checked: breaking the owner subject turns them red;
* `tsc` clean, `next build` succeeds, the full unit project shows 2159 passed; 6 failures exist on the untouched baseline too (`bridge-contract`, `growth-safety`, `growth-worker`, `r0-glossary`, `twin-nav` ×2) and are unrelated.

Not verified against real services (no authorization or no credentials in this session): a real email through Resend/Brevo, the delivery webhooks, a real Supabase session from the standalone origin, a Paystack test transaction, and the production deployment. The only production access used was read-only inspection (migration list, row counts, env var names, Resend domain status).
