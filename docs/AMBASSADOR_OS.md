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

## 7. Release sequence (every step changes production and needs the owner's explicit go-ahead)

Production deploys from branch **`claude/modest-pascal-y5o1bu`** (the live deployment `dpl_14pmSyu4i9wxEsiPLiYGKxFGL9aj` is its commit `dd2ea75`, which is exactly the base of PR 31). A commit message containing `[deploy]` on that branch ships to production; the feature branches carry no such tag. Re-check that the branch has not moved before merging.

1. Merge the **main PR** into `claude/modest-pascal-y5o1bu` *without* `[deploy]`. Nothing deploys.
2. Apply **0138 then 0139** to the `Providia` Supabase project (SQL editor or `supabase db push`). Both are additive; 0139's two relaxations and the rollback are in its header. Verified compatible with the real schema (constraint and index names, `auth.users` columns, levels, live `ambassador-evergreen` campaign). The cron job `partners-notifications` (every 5 min) is created by 0138; it needs the existing `collector_cron_secret` Vault entry, which already serves other jobs.
3. Deploy providia.app (a commit with `[deploy]`, or the Vercel dashboard). Smoke: `GET /api/partners/ambassadors` unauthenticated → 401; `POST /api/cron/partners/notifications` without the secret → 404.
4. Set `AMBASSADOR_APP_ORIGINS` only if the standalone domain differs from the default.
5. **Delivery webhooks** (needs a secret placed in Vercel): production sends through **Brevo** when `BREVO_API_KEY` is set (it is), otherwise Resend. Either keep Brevo and create a Brevo transactional webhook to `https://providia.app/api/webhooks/email/brevo` with the header `Authorization: Bearer <BREVO_WEBHOOK_SECRET>` (≥ 24 random characters, stored in Vercel), or set `MAIL_PROVIDER=resend` and create a Resend webhook for `email.delivered, email.bounced, email.complained, email.delivery_delayed` to `/api/webhooks/email/resend` with `RESEND_WEBHOOK_SECRET`. Resend currently has **no webhook**. Until one exists mails reach `sent` but never `delivered`, and the UI says so.
6. Owner authors and approves at least one **ambassador resource** (the welcome email links to the resource kit; production has none).
7. Owner approves a **commission policy** after legal review (SQL in section 8). Nothing earns before this.
8. Merge and promote the **standalone PR** and deploy with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the publishable key already in Vercel for the main app), `NEXT_PUBLIC_PROVIDIA_URL`. Supabase Auth: the OTP/confirm template must contain `{{ .Token }}` if people sign in with the emailed code. Only after steps 1-3.
9. **Live acceptance** (section 9, column "Production") with your own test account: apply → owner email → Review Application → approve → welcome email → sign in on the standalone site → activate → dashboard; then check `select event_type,status,provider,delivery_state,attempt_count from ambassador_notifications order by seq desc limit 15`.

Rollback: unschedule `partners-notifications` to stop only the worker (rows wait); revert the deploy through Vercel; the migration headers list the exact SQL.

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
