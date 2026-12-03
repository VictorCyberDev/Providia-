# Public release smoke test (read-only)

This script checks public HTTP behaviour, not release eligibility. It sends six unauthenticated GETs, never follows redirects and does not print response bodies. It cannot confirm schema state, that a stage has separate data, or hosted provider integrations. A green health check does not establish account readiness.

```sh
node --test scripts/qa/public-release-smoke.test.mjs
node scripts/qa/public-release-smoke.mjs live-baseline https://providia.app
node scripts/qa/public-release-smoke.mjs staging https://AN_AUTHORIZED_STAGE_ORIGIN
```

- Use a stage only after independently confirming ownership, deployment commit, production/data isolation, and stage-only provider configuration. Known live hosts and the migration alias are refused in staging mode. An accepted host is not proof of isolation.
- Exit 0 means six public checks passed, 1 means an unexpected failure, 2 means the new authority route is absent on the known older live baseline while all other checks passed. None of the codes grants approval. On an operation barrier such as an access guard, report "not tested" instead of removing the guard.
- On the **3 December 2026 23:06 UTC** existing production baseline, health, signup entry, privacy, robots and sitemap were 200; the new signup authority endpoint returned 404. The sitemap root contained **13 child sitemaps**, not 13 pages. This proves release drift only, not broken live signup or missing users. No writes or activation.
- Before release, separately verify tested app SHA, stage-only signup database/migrations, Google and mail flows, Paystack test webhook idempotency, noindex/access policy for the entire stage, and rollback. Preserve the privacy-safe offline worker when rolling back unrelated app changes. Never use this script to waive these gates.
