# Ambassador OS: architecture, commissioning and runbook

Companion PRs: `VictorCyberDev/Providia-` (migrations 0138 + 0139, API, worker) and `VictorCyberDev/Providia-ambassardor` (the standalone frontend).
Section 9 is the verification matrix: it separates what ran against real services from what ran against local test doubles and from what has not run at all.

## 1. One system, two frontends

Providia (this repo, Supabase project `Providia`) is the **only authority** for identity, applications, approvals, referral attribution, missions, ranks, payments, commissions, payouts and email obligations.
The standalone site (`providia-ambassador.vercel.app`) signs people in with the same Supabase project and calls the HTTP API below with `Authorization: Bearer <access token>`. It owns no data. The former Neon database is retired and kept only as reconciliation evidence (section 6).

## 2. Email events (all twelve have a real trigger, an idempotency key, retries and a template)

Every obligation is written **by a database trigger in the same transaction as its cause**, into `ambassador_notifications` (status `pending → processing → sent | retry_scheduled → permanently_failed`, or `suppressed`). `sent` means **the provider accepted** it; `delivery_state` (`unknown, delayed, delivered, bounced, complained`) arrives separately from the provider webhook. Backoff 1, 2, 4, 8, 16 minutes capped at 6 h (±20 %), 6 attempts; a permanently failed mail creates a `high` admin-queue item and attempts an owner email; the admin can Resend.

| Event | To | Trigger | Key | Opt-out honoured |
| --- | --- | --- | --- | --- |
| New application | owner (`OWNER_EMAIL`, read at send time) | insert into `ambassadors` | `app-owner:<id>` | no |
| Application received | applicant | same | `app-ack:<id>` | no |
| Approved | ambassador | status → approved | `approved:<id>` | no |
| Approval complete | owner | same; waits for the ambassador mail (max 30 min) then reports its real state and the failed readiness checks | `approved-owner:<id>` | no |
| Rejected | applicant | status → rejected (reason included) | `rejected:<id>` | no |
| More information / reply | applicant / owner | info request created / answered | `info:<req>` / `info-response:<req>` | no |
| First mission assigned | ambassador | first row in `ambassador_missions`; due +24 h, suppressed if already started | `first-mission:<id>` | yes |
| Mission verified | ambassador | mission → verified (by a person or by the platform from real activity) | `mission-verified:<mission>` | yes |
| Rank advanced | ambassador | level re-check after a verified mission or attribution change, plus a recovery sweep in cron; never announces a demotion; existing ambassadors start at their current level | `rank:<id>:<rank>` | yes |
| Commission earned | ambassador | row inserted into `commission_ledger` | `commission:<ledger id>` | yes |
| Payout processed | ambassador | commission rows become `paid` through a payout; one mail per payout, due +2 min | `payout:<payout id>` | **no** (financial) |

Opt-out uses the existing `digest` unsubscribe (`email_optouts`). A suppressed mail keeps its reason (`recipient_opted_out`, `already_started`, `ambassador_not_in_programme`, `payout_not_paid`).

## 3. "Provisioned" is verified independently

Approval calls `ambassador_provision` (assigns the first mission, creates one canonical 10-character link in a live campaign) and then **`ambassador_provision_check`**, which tests each of these on its own evidence: verified account that can sign in (not deleted or blocked), application email equals the account email, profile exists, status allows access, a live campaign exists, a mission is assigned, a canonical link in a live campaign exists; plus the optional "approved resources exist". The admin decision response carries `complete` and `reasons[]` from `decisionVerdict()`: **a missing notification record, an unsent or unaccepted mail, a missing check list or any failed required check is never `complete`**. `reprovision` is an idempotent admin repair action.

## 4. Commissions, payouts, clawback

* Commission is priced by a **versioned, owner-approved policy** (`ambassador_commission_policies`: rate, first-payment-only, earning level, minimum payout, sign-off reference). **None is seeded: nothing earns until you approve one.** Rows record `policy_version`. The ambassador must be active and at the earning level (Operator and above).
* One real transfer can pay several commissions, so the transfer reference is unique on `ambassador_payouts.transfer_reference` (the ledger's old global unique index now applies to creators and partners only).
* Flow: commission `held → approved` (admin; the payment must still be a successful, unrefunded one) → ambassador requests a payout of the available approved balance (policy minimum, one open request) → admin approves or rejects (reason required, rows released) → admin records the **real transfer reference** → rows become `paid`. A row can only become `paid` through a paid payout (database guard). If a refund changed the numbers after the request, mark-paid is refused (`payout_stale`). Money moves outside Providia; nothing here initiates a transfer.
* Refund: unpaid commission becomes `reversed`. A commission that was **already paid** becomes `reversed` with its payout evidence kept, raises a `commission_clawback` admin action and shows as **`clawback_outstanding`** in reconciliation until an admin records how it was resolved (recovered, offset or written off, note required).
* `ambassador_commission_reconciliation()` reports, over all rows: orphan payments, live commissions on refunded payments, arithmetic and base mismatches, duplicates per payment, paid rows without payout evidence, payout total mismatches, outstanding clawbacks (and an info line for legacy rows without a policy version).
* Multi-level override commission is **not** built: it needs explicit business and legal approval.

## 5. APIs used by the standalone site (all Bearer; CORS only for `AMBASSADOR_APP_ORIGINS`, default `https://providia-ambassador.vercel.app`, never with credentials)

```
Ambassador   GET|POST|PATCH /api/partners/ambassadors   GET|POST .../info   GET|POST .../program   POST .../links   GET|POST .../earnings
Admin        /api/partners/admin/{ambassadors,campaigns,resources,missions,commissions,notifications}  (+ /ambassadors/[id])
             POST /api/admin/ambassadors/[id]/program (legacy mission review)   GET|POST /api/admin/commissions (creators/partners)
Provider     POST /api/webhooks/email/{resend|brevo}        Recovery  POST /api/cron/partners/notifications  (CRON_SECRET)
```

## 6. Reconciliation of the retired Neon database (read-only, 2026-11-10; re-checked against production 2026-11-11)

Counts and hashes only. Neon holds 3 ambassadors (all manually "approved"), 2 clicks, 1 signup, 2 payments, 2 `pending` commissions totalling ₦990. Two of the three emails have no Providia account; the third has one but no ambassador record. Neither payment reference exists in Providia's `payments` (which holds one real payment). Looks like test fixtures created the day the project was provisioned.
**Decision: migrate nothing.** Importing would fabricate standing and earnings; the three people can apply through the real flow. Neon is left untouched as evidence.
**Legacy referral links:** the old codes (6 letters + 4 hex) look canonical once lower-cased, so the old redirect forwarded them to `/join` where they matched nothing (and could collide with a real code). The standalone now lists all three by sha256 hash: mapped → canonical link, unmapped → "retired link" notice, **never forwarded**. None can be mapped (no verified identity); to map one later add `"<hash>": "<canonical code>"` in `lib/legacy-codes.ts`.
Production at inspection: 2 ambassadors (both `active`, both would pass every readiness check), 1 approval invite (`sent`), 0 attributions, 0 `commission_ledger` rows, 1 payment, **0 approved ambassador resources**.

## 7. Release sequence (every step changes production; the owner authorised steps 1-3 on 2026-11-11 with safeguards)

Production deploys from branch **`claude/modest-pascal-y5o1bu`** (live deployment `dpl_14pmSyu4i9wxEsiPLiYGKxFGL9aj` = commit `dd2ea75`, exactly the base of PR 31; re-checked 2026-11-11, unchanged). A commit message containing `[deploy]` on that branch ships to production. The Supabase project is on the **free plan: no managed backups or PITR**, so rollback rests on the logical checkpoint below.

**Status of this release: NOT YET APPLIED.** All preflight gates passed (below). The first production migration could not be applied because the platform's `apply_migration` requires a human confirmation within 2 minutes and the prompt expired twice. No production object was changed except the free checkpoint tables.

Preflight gates already satisfied (2026-11-11):
* PR 31 head `6680d36`; base = live production commit; fast-forwardable.
* CI on the head: typecheck, lint, **production build** and the real-Supabase-local database job (`m3-database-acceptance`) pass. The Playwright job fails to *load* the repo's own suite (`Cannot find module 'server-only'`) and the same 6 unit tests fail on the untouched base; the base commit's CI is red too. Two earlier CI blockers were fixed in this PR (6 lint errors; `ubuntu-latest` now 26.04, which Playwright 1.56 does not support: job pinned to 24.04).
* 0138 and 0139 reviewed statement by statement: nothing destructive executes at migration time; replaced objects are constraints/indexes on tables with 0 rows or idempotent re-creations.
* Every table, column, function, the unique `level_key`, and the `collector_cron_secret` Vault entry that the migrations reference exist in production; no name clashes.
* Rehearsed on a database built to 0137 **seeded with production-shaped data** (2 active ambassadors, links, missions, an approval invite): existing rows unchanged, no emails fabricated, levels backfilled, both ambassadors pass every readiness check, no commission policy exists.
* **Recovery checkpoint** (in the Providia database, locked to clients): `private.ckpt_20261111_<table>` for ambassadors, ambassador_campaigns, ambassador_status_log, ambassador_approval_invites, ambassador_missions, ambassador_mission_templates, ambassador_resources, ambassador_resource_versions, ambassador_levels, referral_links, referral_attributions, referral_link_visits, commission_ledger, email_optouts, plus `private.ckpt_20261111_ddl` (106 definitions: 23 ambassador functions, constraints, indexes, triggers, cron jobs). Drop them after a successful release.

Order (migrations first: the current production code stays compatible with the new database; the reverse order would break approvals):
1. Apply **0138**, then **0139**, each as one atomic migration (the migration files are the source; every statement is idempotent or additive). Verify: `select count(*) from pg_tables where tablename in ('ambassador_notifications','ambassador_payouts')` = 2, the cron job `partners-notifications` exists, and compare `md5(prosrc)` of the `ambassador_%` functions with a local build of the migrations to catch any transcription error.
2. Merge PR 31 into `claude/modest-pascal-y5o1bu` with `[deploy]` in the merge commit message (this is the deploy trigger). Smoke: `GET /api/partners/ambassadors` unauthenticated 401; `POST /api/cron/partners/notifications` without the secret 404; CORS preflight from the standalone origin 204 with the matching origin and no credentials header; evil origin gets no CORS header.
3. **Delivery webhooks** (account findings, 2026-11-11): production sends through **Brevo** (`BREVO_API_KEY` is set). The Resend account is on the **free plan (100 emails/day, 3,000/month), shared with other products**, so switching ALL mail with a global `MAIL_PROVIDER=resend` could disrupt existing flows. Use the scoped switch instead: set **`AMBASSADOR_MAIL_PROVIDER=resend`** (only ambassador mail moves) and create ONE Resend webhook to `https://providia.app/api/webhooks/email/resend` for `email.delivered, email.bounced, email.complained, email.delivery_delayed`, storing its signing secret as the sensitive Vercel variable `RESEND_WEBHOOK_SECRET`; redeploy so the variables apply. Resend webhooks are account-wide, so events for the account's other domains also arrive: the handler matches only known message ids, acknowledges the rest and stores/logs nothing. Resend currently has no webhook (no duplicates to remove).
4. Standalone: set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the publishable key), `NEXT_PUBLIC_PROVIDIA_URL=https://providia.app` on the Vercel project `providia-ambassador`, merge PR 1, deploy, verify (auth config, API connectivity, CORS, admin restriction, `/r/<code>` routing). Only after the backend is verified healthy. The old Neon/Paystack/`ADMIN_PASSWORD` variables on that project are obsolete and should be removed by the owner.
5. Owner authors and approves at least one **ambassador resource** (production has none) and, after legal review, a **commission policy** (section 8). Nothing earns before that.
6. **Live acceptance** with your own test account (section 9, column "Production").

Rollback: unschedule `partners-notifications` to stop only the worker (rows wait); revert the deploy in Vercel (`isRollbackCandidate` on the previous deployment); restore `ambassador_transition` and the replaced constraints from `private.ckpt_20261111_ddl`; the migration headers list the exact SQL.

## 8. Operator reference

```sql
-- commission policy (nothing earns until this exists; get legal review first)
insert into ambassador_commission_policies (version,status,direct_rate_bps,min_payout_minor,approved_by,approved_at,approval_reference)
values ('v1','approved',<bps>,<minor units>,'<you>',now(),'<sign-off reference>');
-- mail health
select status, delivery_state, count(*) from ambassador_notifications group by 1,2;
```

## 9. Verification matrix

Levels: **SQL** = fresh PostgreSQL 16 with all 123 migrations; **Unit**; **Integration** = real worker over the real SQL, email faked; **Stack** = real main app + real standalone site + real SQL + real Chromium on two origins, with only the identity provider/PostgREST layer and outbound HTTP replaced by test doubles (`tests/stack/README.md`); **Provider** = real Resend with its documented test recipients; **Production** = the live system.

| Requirement | SQL | Unit / Integ. | Stack | Provider | Production |
| --- | --- | --- | --- | --- | --- |
| Application persisted once, owner + applicant obligations atomic | PASS | PASS | PASS | n/a | NOT RUN |
| Owner email content and secure review link | n/a | PASS | PASS | PASS (template accepted) | NOT RUN |
| Approval, no double approval, welcome + owner confirmation | PASS | PASS | PASS | PASS (accepted, delivered) | NOT RUN |
| Completion needs positive evidence (missing records) | n/a | PASS | PASS | n/a | n/a |
| Independent readiness checks, re-provision | PASS | PASS | PASS | n/a | prediction only (2 existing ambassadors would be ready) |
| Provider failure, retry, recovery worker, permanent failure alert | PASS | PASS | PASS | n/a | NOT RUN |
| Acceptance vs delivery kept separate | PASS | PASS | PASS (signed webhook) | PASS (delivered vs bounced reported by provider) | NOT RUN (no webhook configured) |
| Delivery webhook signatures | n/a | PASS | PASS | NOT RUN | NOT RUN |
| Cross-origin sign-in, CORS, Bearer only, forged/expired tokens | n/a | PASS | PASS (real browser preflight; IdP double) | n/a | **NOT RUN: needs a real Supabase environment** |
| Referral link, `/join`, cookie, visits, k-anonymous dashboard | PASS | PASS | PASS | n/a | NOT RUN |
| Legacy referral codes never forwarded | n/a | PASS | PASS | n/a | n/a |
| Campaigns, resources, missions (create, assign, evidence, verify) | PASS | PASS | PASS | n/a | NOT RUN |
| Commission policy, earning, idempotency, wrong-amount, replay | PASS | PASS | PASS (real webhook route, Paystack verify double) | NOT RUN | NOT RUN |
| Payout request, approve, real-reference paid, stale refusal | PASS | PASS | PASS | n/a | NOT RUN |
| Refund reversal and paid-then-refunded clawback tracking | PASS | PASS | PASS | n/a | NOT RUN |
| Rank, mission, commission, payout, first-mission emails | PASS | PASS | PASS | PASS (payout mail accepted; bounce reported) | NOT RUN |
| Mobile 375 px, a11y labels, targets, no overflow | n/a | n/a | PASS | n/a | NOT RUN |
| Admin permissions (non-admin 403 on every admin route) | n/a | n/a | PASS | n/a | NOT RUN |
| Security advisories (both apps) | n/a | `npm audit` 0 | n/a | n/a | n/a |
| Production branch confirmed; PR 31 base = live revision | n/a | n/a | n/a | n/a | PASS (read-only) |
| Migration compatibility with the real schema | n/a | n/a | n/a | n/a | PASS (read-only inspection) |

Known gaps and limits: the Paystack calls, the identity provider and PostgREST were test doubles in the stack (the shim does not enforce RLS or grants; `tests/sql` covers those); no real Paystack test transaction was made; no real person's address received any email in this work; 6 unrelated unit tests fail identically on the untouched base (`bridge-contract`, `growth-safety`, `growth-worker`, `r0-glossary`, `twin-nav` ×2).
