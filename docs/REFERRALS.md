# Referral flywheel, value-moment shares and campus ambassadors (M23)

Referrals here are built around genuine moments of value (an eligibility insight, a readiness diagnosis, a learning milestone, an opportunity worth a look, an application milestone), not raw invite counts. Attribution is first-party, survives from the invite click through activation to outcome measurement, and nothing is rewarded before the invited person has actually used Providia.

Code: `src/domain/partners/{activation,abuse,attribution,moments,ambassador}.ts` (pure rules), `src/lib/referral/` and `src/lib/partners/` (server services), `src/app/api/partners/**`, `src/app/join/**`. Database: migrations `0075` (attribution), `0076` (shares), `0077` (ambassadors). Tests: `tests/sql/partners-{referral,shares,ambassadors}.sql`, `tests/unit/{referral-*,partners-moments,partners-ambassador,partners-migrations,partners-api}.spec.ts`.

It extends, never duplicates, what existed: `profiles.referral_code`, `public.referrals` (0001), `claim_referral` (0002), the additive `referrals.source_channel` / `campaign` columns and the aggregate `growth_referral_events` (0067).

## The funnel

```
invite click           /join/<code>                anonymous daily counter + pv_ref cookie (30 days, strictly necessary)
   -> signup           handle_new_user / claim_referral -> referral_attach()   referrals row + referral_attributions row + 'signup' event
   -> email confirmed  confirm_referral()          'email_confirmed' event. Does NOT reward.
   -> network note     POST /api/partners/referral/network (best effort)       keyed one-way network code, anti-abuse only
   -> activation       referral_evaluate()         deterministic; 'behaviour' events, then 'activated'
   -> reward           inside activation only      referrer's ACTIVATED count reaches the private goal
   -> outcome          referral_evaluate()         only with the member's own consent; 'outcome' events
```

One referred account has exactly one `referral_attributions` row (first inviter wins). Every funnel event copies that row's referrer, link, moment, channel and campaign, so attribution cannot change mid-funnel (`attributionIntact()` checks this; the SQL unique key `(referred_id, kind, detail)` makes every event idempotent).

### Definitions (explicit and deterministic; mirrored in SQL and asserted equal by tests)

* **Meaningful behaviour**, read from the member's own synced state: `profile_completed` (country and level set), `saved_opportunity`, `learning_started` (enrolled in a course), `application_started` (in progress, submitted or decided).
* **Activation**: email confirmed AND at least 2 distinct behaviours AND the account is at least 24 hours old AND the attribution is not held or rejected. The 24 hours (`referral_min_activation_age_hours`) stops a script manufacturing an activation in one sitting.
* **Outcome**: `application_submitted`, `course_completed`. Recorded only for activated accounts whose own settings have the "anonymous improvement" consent switched on (`user_state.state.consents.anonImprove.on`). No consent means nothing is recorded, which is not the same as zero. Outcomes are only ever reported in aggregate.
* **Reward**: the existing "reaching the private goal unlocks Plus for N months" rule, now counted on ACTIVATED referrals instead of confirmed emails. `confirm_referral` no longer rewards. The reward is granted by `referral_reward_check`, called from exactly one place (inside the activation step), once per referrer (`referral_rewards` primary key). Referrers already at the goal under the old rule keep what they were given (a `legacy_confirmed` row) and cannot be paid twice. The reward still sets `plan`/`plus_until`/`plus_source = 'referral'` exactly as the 0001 function did; this workstream does not touch payments or billing.

`my_referral_progress()` keeps its keys (`confirmed`, `stage`, `rewarded`) so existing clients work; `confirmed` now means activated, and it adds `activated` and `joined`.

### Anti-abuse (`src/domain/partners/abuse.ts`, mirrored in SQL)

| Rule | Effect |
| --- | --- |
| Self-referral | never attributed (table check and resolver) |
| Velocity | more than 30 sign-ups for one referrer in 24 hours: the newest are HELD |
| Network cap | more than 2 accounts of one referrer on one network: the extras are HELD |
| Same network as the referrer's own trial claim | HELD |
| Unknown network (no code recorded, too late, no server key) | unknown, not suspicious: nothing is held because of it |

The network code is the keyed one-way code the free-trial flow already uses (`src/lib/trial.ts`: HMAC of the IPv4 address or IPv6 /64 with the server key), so it is comparable with `private.trial_claims`. The address is never stored or logged. It is recorded only against an attributed account under 24 hours old and only once. Campuses share networks, so the rules are per referrer: two referrers on one campus never affect each other; the consequence is that one referrer who legitimately invites more than two housemates on one connection will see the third held until a person releases it. HELD accounts are not counted anywhere (not in the progress meter, not in ambassador numbers, not in rewards) until `referral_review(release)`; `reject` is final. Review is an admin action (`/api/partners/admin/referrals`) and is logged with the admin's email.

Limits of this design, stated plainly: a determined abuser with many networks and many real-looking behaviours can still farm accounts slowly; the defences raise cost, they do not make fraud impossible. Rewards are small (a few months of Plus) and are the only thing at stake.

## Tracked links

`referral_links`: a member's link for a (moment, channel, campaign). Created through `POST /api/partners/referral/links` (owner is the session user). Channels and moments come from closed lists; campaigns match `^[a-z0-9_-]{0,60}$`; at most 60 live links per member. The code is 10 lowercase letters or digits and is distinct from the 8-hex profile code. `referral_resolve()` accepts either, so old invite links keep working (channel `direct`).

`/join/<code>` (route handler, additive): counts the visit in `referral_link_visits` (link, day, count: no visitor id, no IP, no user agent), sets the existing `pv_ref` cookie and forwards to `/signup?ref=<code>`. An unknown code is dropped when the backend can tell. The invite page (`/app/invite`) lets a signed-in member label the link with where they share it.

## Value-moment shares

`POST /api/partners/referral/share` creates a small frozen snapshot at `/join/share/<token>` (20 hex characters from `gen_random_uuid()`), with its own tracked link. Privacy rules, enforced three times (TypeScript, the SQL function, a table check):

* The payload may contain only: `opportunities` (up to 5 slugs), `opportunity`, `role`, `course`, `milestone`, `verdict`, `band`, `status`. No key is free text; values are slugs or enumerations. A request with any other key (name, email, CGPA, country, document...) is refused, not trimmed.
* Titles and dates are looked up from the PUBLIC catalogue when the page renders. A slug that does not resolve is dropped.
* `verdict`, `band` and `status` describe the member's own result and are stored only when the member lists them in `fields`. Otherwise the page says only that they looked.
* Claims about progress are verified by the database before being stored: a completed course needs a `learn_course_completions` row, a started one a `learn_enrollments` row, an application milestone an application in the member's synced state. The readiness band is computed by the server from the evidence ledger (`diagnose()`), never taken from the browser. Unverifiable means refused.
* Shares expire after 90 days, can be revoked (which also stops the link attributing), and are capped at 20 per member per day. The public page is `noindex` and reads no account.

## Campus ambassadors

Lightweight on purpose: `ambassadors`, `ambassador_status_log`, `ambassador_campaigns`, `ambassador_resources` and `ambassador_resource_versions`, plus functions.

* Graph (enforced by a trigger as well as in code): `applied -> approved | rejected`; `approved -> active | paused`; `active -> paused`; `paused -> active | rejected`; `rejected` is final. An ambassador may start (`approved -> active`) and pause themselves; approval, rejection and un-pausing are admin decisions. Every change is logged with its actor.
* Admin flow uses the existing admin check (`ADMIN_EMAILS`): `/api/partners/admin/ambassadors` (list, transition, campaigns, resources).
* Campaigns are `draft | live | ended`. Only an ACTIVE ambassador can create a tagged link, and only for a LIVE campaign.
* Resources are versioned. New text is always a new draft version; an approved version is immutable (trigger); ambassadors read only the latest APPROVED version of each resource and only when active.
* Dashboard (`ambassador_dashboard` then `buildDashboard`): an ambassador sees only their own links, in aggregate. Every user-derived count below k = 5 distinct people is returned as `{count: null, suppressed: true}`; the TypeScript layer re-checks k and applies complementary suppression (if exactly one cell of a column is hidden while the total is visible, the smallest visible cell is hidden too, so nothing can be recovered by subtraction). No person id, name, email, date per person or contact detail is part of the shape (a test asserts the keys). Held and rejected accounts are not counted. Outcomes include only members who chose to share anonymous usage.
* Ambassador page: `/partners/ambassador` (sign-in required; apply, approved messages, links, results).

## API

| Route | Who | Purpose |
| --- | --- | --- |
| `POST /api/partners/referral/links` | member | create or return a tracked link |
| `POST/DELETE /api/partners/referral/share` | member | create or revoke a share |
| `POST /api/partners/referral/network` | member (new account) | record the network code once, best effort |
| `GET/POST/PATCH /api/partners/ambassadors` | member | overview and dashboard, apply, start or pause |
| `POST /api/partners/ambassadors/links` | active ambassador | tagged link for a live campaign |
| `GET/POST /api/partners/admin/ambassadors` | admin | applications, transitions, campaigns, resources |
| `GET/POST /api/partners/admin/referrals` | admin | held queue, release or reject |
| `POST /api/partners/cron/evaluate` | `CRON_SECRET` | re-run activation and outcome rules (idempotent) |

All state-changing routes require a session (bearer token, or cookie plus a same-origin check), bound bodies at 16 KB, validate with zod (`.strict()`, paths only in errors) and answer 503 when accounts are not configured. Database access is only through the allowlisted service-role functions in `src/lib/partners/rpc.ts`; no code here reads or writes a table directly.

## What is NOT done

* No admin screens: the admin flows are API-only (`docs/integration/partners.md` has the calls). The admin area belongs to another workstream.
* The scheduled evaluation needs the pg_cron line in `docs/integration/partners.md`; until it is applied activation only happens when that route is called.
* Network capture depends on the new account passing through the sign-up screens while signed in; if it never does, the network stays unknown.
* A share cannot verify an eligibility verdict (eligibility is computed in the browser); it is flagged on the page as the member's own and unverified.
* No real-database end-to-end of the HTTP layer was run: the SQL was proved on a real Postgres (`tests/sql/partners-*.sql`), the HTTP and service layers against an in-memory model of the same contract.
