# Authority / Today / Distribution (M20-M22): integration changes for the orchestrator

Everything below is outside the paths owned by this workstream. Nothing in it has been applied.

## 1. next.config.ts: trace authored content into the new routes

The Today compiler reads `content/courses`, `content/paths` and `content/simulations` at request time (same loaders as Learn and Mastery).
Add to `outputFileTracingIncludes`:

```ts
"/today": [...courseFiles, ...simulationFiles],
"/today/**": [...courseFiles, ...simulationFiles],
"/newsroom": [...courseFiles, ...simulationFiles],
"/newsroom/**": [...courseFiles, ...simulationFiles],
"/app/today": [...courseFiles, ...simulationFiles],
"/api/today/**": [...courseFiles, ...simulationFiles],
"/api/cron/authority/**": [...courseFiles, ...simulationFiles],
```

Without it the curriculum franchises (Skill Signal, Career Pathway, Work Simulation, Career Question, the learning section of the personal
edition) compile to nothing in production: the loaders swallow the missing directory and the edition honestly omits them.

## 2. Environment

| Variable | Needed for | Notes |
| --- | --- | --- |
| `CRON_SECRET`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_SITE_URL` | all three jobs | already exist |
| `BREVO_API_KEY` or `RESEND_API_KEY` | the weekly edition email | already used by `src/lib/notify.ts`; without either the email job exports instead of sending |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Telegram sender | optional, server only; without both the Telegram job exports. Never commit them |

No variable is needed for WhatsApp or generic social: there is no sender (see `docs/DISTRIBUTION.md`).

## 3. Schedules

Already in migration `0074_cron_authority.sql` (pg_cron through the existing `private.call_collector`, which posts to `/api/cron/<job>` with the
vault `CRON_SECRET`): `authority-compile` 05:25 UTC daily, `authority-distribute` every 15 minutes, `authority-freshness` 05:45 UTC daily.
Nothing runs on GitHub Actions. Apply migrations `0070`-`0074` in order; `0073` re-creates `growth_api_enqueue_distribution_job` (M18) with the
widened unique key; operator jobs behave as before (covered by `tests/sql/authority-distribution.sql` and the existing `growth-core.sql`).

## 4. Sitemap and discovery

Add the public URLs (all server-rendered, indexable): `/today`, `/newsroom`, `/newsroom/feed.xml` is a feed (not a sitemap URL), every published
edition `/today/<date>` and every published item `/newsroom/<slug>`. Source of truth: `listArchive()` and `listItems()` in
`src/lib/today/public.ts` (database rows when configured; the live compile otherwise). Use each asset's `updatedOn` as `lastmod` and omit
`lastmod` when it is null. Optionally register newsroom items as discovery entities.

## 5. Navigation

* App shell: add "Today" -> `/app/today` (private; the proxy already marks `/app` noindex).
* Public header or footer: add "Today" -> `/today` and "Newsroom" -> `/newsroom`.
* Optional autodiscovery in the web layout: `<link rel="alternate" type="application/atom+xml" href="/newsroom/feed.xml">` (the pages already
  set it through metadata `alternates.types`).

## 6. Email consent kind (decision for the owner of `reminders.ts` and the unsubscribe pages)

The edition email is gated by the existing weekly-digest consent (`consents.digest`) and the existing `email_optouts` kind `digest`, and uses the
same signed unsubscribe link, so no consent surface changes. That is why it is sent weekly, not daily. A dedicated daily "Today" kind would need:
a new `EmailKind` in `src/lib/reminders.ts`, a new `AccountConsentKey` in `src/lib/store.ts`, the toggle in notification settings, and the
`/unsubscribe` page and `validUnsubscribe` to accept it. This workstream did not touch those files.

## 7. Wording decision to be aware of

The brief names franchises "Verified Change" and "newly verified opportunities". The repository's trust glossary (`src/lib/trust-glossary.ts`,
test `tests/unit/r0-glossary.spec.ts`, `docs/PRODUCT-RULES.md`) keeps the word "Verified" off public surfaces ("Checked" says when we looked).
Public copy therefore says "Recorded Change" / "Newly checked" and explains the meaning on the page. Internal ids (`verified_change`,
`new_opportunity`) keep the brief's names. If product wants the word back, the glossary and its test must change first.

## 8. Test and rehearsal commands

* Unit: `NEXT_PUBLIC_DEMO_MODE=1 npx playwright test --project=unit tests/unit/authority-*.spec.ts tests/unit/today-*.spec.ts tests/unit/distribution-*.spec.ts`
* Migrations and SQL tests (runs `tests/sql/authority-content.sql`, `authority-distribution.sql` with the rest):
  `REHEARSAL_DB=<db> PGHOST=/tmp PGPORT=5544 PGUSER=postgres scripts/rehearse-migrations.sh`
* Real-parallelism and end-to-end rehearsals are shell scripts, which `rehearse-migrations.sh` does not run (it only runs `tests/sql/*.sql`). Run
  them after it, against the same database, or add two lines to the rehearsal script:
  `tests/sql/authority-concurrency.sh` and `tests/sql/authority-rehearsal.sh` (the latter compiles the real newsroom in TypeScript and pushes
  every real payload through the database functions, rolled back).

## 9. Known failing tests not caused by this workstream

`tests/unit/m5-search-integrity.spec.ts` (2 tests) and `tests/unit/opportunity-domain.spec.ts` (1 test) fail in this checkout because the generated
`src/data/opportunities.ts` carries no `domain` identity on its records (`grep -c '"domain"' src/data/opportunities.ts` is 0). This workstream
reads `o.domain?.programmeSlug ?? o.slug`, so it works with or without the identity. Regenerate the data (`scripts/build-opportunities.mjs`).
