# Distribution Compiler (M22)

One canonical asset becomes channel-native derivatives for **Providia web, email, WhatsApp, Telegram and generic social**. Each channel has
its own pure compiler with its own constraints; a derivative never adds a fact. Delivery is idempotent, race-safe, bounded in retries, and
**never records a send that did not happen**.

| Part | Where |
| --- | --- |
| Channel compilers (pure) | `src/domain/distribution/channels/{web,email,whatsapp,telegram,social}.ts`, checker `check.ts` |
| Canonical input from a stored version | `src/domain/distribution/distributable.ts` |
| Idempotency key, backoff, job plan | `src/domain/distribution/idempotency.ts` |
| Email eligibility rule | `src/domain/distribution/optout.ts` |
| Queue (SQL) | migrations `0072` (columns, `distribution_deliveries`), `0073` (functions) |
| Worker, store port, in-memory mirror | `src/lib/distribution/{worker,store,memory-store}.ts` |
| Adapters | `src/lib/distribution/adapters.ts`, wiring `runtime.ts`, recipients `recipients.ts` |
| Cron | `/api/cron/authority/distribute` (pg_cron `authority-distribute`, every 15 minutes) |

## Channel compilers and constraints

| Channel | Output | Constraints (enforced by `checkPayload`, tested) |
| --- | --- | --- |
| web | path, canonical URL, title, description, updatedOn | title <= 70, description <= 160, site-relative path |
| email | subject, preheader, html, text | subject 1-70 and not shouting, preheader <= 110, <= 7 list items, one call to action, HTML escaped, `%%UNSUBSCRIBE_URL%%` in html and text, no script, <= 100 KB |
| whatsapp | plain text body, `*bold*` title, up to 5 bullets, raw link | <= 1000 characters, no HTML, no markdown links; payload states that opt-in and an approved template are required |
| telegram | Bot API `sendMessage` fields, `parse_mode: HTML` | `<b>`/`<a>` only, `&`, `<`, `>` escaped, well under the 4096 limit (1500 budget) |
| social | main post + short thread | every post <= 280 with a link counted as 23, one link per post, <= 2 hashtags (none by default) |

The shared invariant: every number, month, currency symbol and URL in a derivative already exists in the canonical asset (title, summary,
highlight lines, its URLs). Query strings are ignored for URLs (UTM tags allowed). A payload that breaks a constraint is rejected at
enqueue and never queued.

## Queue semantics (migrations 0072, 0073)

Rows live in the M18 tables `growth_distribution_jobs` / `growth_distribution_results`, extended additively. Jobs created by this workstream have
`worker_kind = 'authority'` and start as `scheduled` (not `queued`), so the M18 operator verbs never list or complete them.

* **Idempotency**: `idempotency_key = sha256(version | channel | segment | slot)`, unique. Computed in SQL (`distribution_idempotency_key`)
  and in TypeScript, pinned by one test vector in both test suites. A retried run derives the same key and the enqueue is a no-op.
* **Claiming**: `distribution_claim` selects due jobs `FOR UPDATE SKIP LOCKED` and stamps owner and lease, so two workers never get the same job.
  Proved with real parallel sessions by `tests/sql/authority-concurrency.sh` (60 jobs, 8 workers: each claimed exactly once).
* **Ownership**: only the claiming worker can complete or fail a job; a second completion is refused (`distribution:not_claimed`); one result
  row per attempt (unique `(job_id, attempt)`).
* **Retries**: a retryable failure goes to `retry_wait` with exponential backoff (60s, 120s, 240s ... capped at 6h), bounded by `max_attempts`
  (default 5), then **`dead_letter`**. A permanent failure dead-letters at once. `distribution_requeue` puts a dead-letter or indeterminate job
  back only with a human reason.
* **Crashes**: a worker that dies mid-send leaves a lease that expires into **`indeterminate`**, which is never retried automatically (a
  possible double send is worse than a visible miss an operator can requeue).
* **Per-recipient guard**: email fan-out reserves each recipient (`distribution_reserve_delivery`) before sending, so a retried job never
  emails the same person twice and resumes with only the failures.
* **States**: `sent` = a provider accepted it (`publication_state = published`); `exported` = a ready-to-send payload was produced and nothing
  was sent (`publication_state = exported`, no external id invented); `skipped`; `retry_wait`; `dead_letter`; `indeterminate`. Scheduled state
  (`status`, `scheduled_for`, `next_attempt_at`), publication state, result rows (`outcome`, `error`, `attempt`), external id and last error are
  all persisted.

## Adapters (what is real and what is not)

| Channel | State | Behaviour |
| --- | --- | --- |
| web | real | confirms the version is published in the database (the page route serves the published version) and records `sent` with the path as external id |
| email | real, on the repo's infrastructure | `sendEmail` (`src/lib/notify.ts`: Brevo, or Resend). Honours the **weekly-digest consent** and `email_optouts` through `emailDecision`, the same rule `reminders.ts` applies (consent on, no unsubscribe after it was last turned on, confirmed address, not deleting); uses the same signed unsubscribe link and RFC 8058 headers; the plan never changes who is emailed. With no `BREVO_API_KEY`/`RESEND_API_KEY` it **exports** and says so. Goes out once a week (Monday UTC) because it rides the weekly-digest consent |
| telegram | real only with credentials | Bot API `POST https://api.telegram.org/bot<token>/sendMessage` (`chat_id`, `text`, `parse_mode`, `link_preview_options`). Disabled unless `TELEGRAM_BOT_TOKEN` (shape-checked) and `TELEGRAM_CHAT_ID` are set; otherwise exports with "adapter not connected: needs a Telegram bot token (TELEGRAM_BOT_TOKEN) and a chat id (TELEGRAM_CHAT_ID)". 429/5xx/network = retry; other 4xx or `ok:false` or a missing `message_id` = permanent; the token never appears in stored errors |
| whatsapp | **not connected** | exports the payload; "adapter not connected: needs WhatsApp Business Platform credentials and an approved message template". No endpoint is invented |
| social | **not connected** | exports the payload; "adapter not connected: needs a connected social network account and its API credentials". No endpoint is invented |

A test asserts the only host named in adapter code is `api.telegram.org`.

## Not done / honest gaps

* The email adapter and the Telegram sender were tested with injected fakes only; no real message was sent from this workstream.
* WhatsApp and social have no sender at all (by design, until credentials exist). Exports sit in `growth_distribution_jobs.payload`
  (`status = exported`); there is no UI to download them yet.
* Email segments: only `digest_subscribers`. There is no per-segment targeting beyond the consent.
* The worker has no per-channel rate limiting beyond the 20-jobs-per-run claim limit and the email time budget.
