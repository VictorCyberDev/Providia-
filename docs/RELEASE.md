# Release notes: how production is deployed

Written for R0.2 from the repository and from read-only Vercel deployment records fetched on 2026-10-16. Every statement cites its source. Anything the repo cannot show is marked UNVERIFIED. Nothing here changes a deployment setting.

## What the repo contains

- There is no `vercel.json`, no `.vercelignore` and no `ignoreCommand` in the repository (`ls -a` at the repo root shows none). Build and ignore settings live in the Vercel project, not in git.
- Build command: `npm run build` (`package.json` scripts). Its `prebuild` step runs `node scripts/build-opportunities.mjs && node scripts/rates.mjs`, which regenerates `src/data/opportunities.ts` and `src/data/rates.json` on every build (`package.json`; `scripts/build-opportunities.mjs`). Collector rows are merged in at build time (`docs/DAILY-OPPORTUNITIES.md`, top note).
- GitHub workflows: `.github/workflows/ci.yml` runs on every push and pull request: `npm ci`, typecheck, lint, `npm run build`, then `npm run test:e2e` (all Playwright projects). It has no deploy step. `.github/workflows/m3-supabase-local.yml` runs on pushes to the milestone-3 branch and on pull requests that touch `supabase/**`.
- The deploy hook is used in one place: `publish()` in `src/lib/collector/pipeline.ts` (lines 264 to 276) posts to `DEPLOY_HOOK_URL`.

## Which branch is production

- `claude/modest-pascal-y5o1bu` (`docs/DAILY-OPPORTUNITIES.md` line 20; `docs/M2_OPPORTUNITY_DOMAIN_CORE.md` line 10). `git ls-remote origin` shows that branch and the default `HEAD` both at `05e107d`.
- Vercel records agree: every production deployment read (for example `dpl_9r6HqfgBF18zVkKjbX686apgNVaK`) has `githubCommitRef: claude/modest-pascal-y5o1bu` and `target: production`.
- R0 (`r0-global-readiness`), R0.1 (`r0-1-truthfulness`) and R0.2 (`r0-2-claims`) are not merged. Each branch is built on the previous one, so `r0-2-claims` contains all three.

## What the `[deploy]` convention does

- Documented in `docs/DAILY-OPPORTUNITIES.md` line 20 ("Production deploys from the production branch when a commit message contains `[deploy]`") and line 48.
- Evidence from Vercel records: a git-triggered deployment whose commit message lacks `[deploy]` ends `CANCELED` with `errorLink: https://vercel.com/docs/platform/projects#ignored-build-step`. Examples: `dpl_CC2QLCaYpmHd5K7bXWGyTC3iqG2Y` (production branch merge commit `762ad77`, 2026-10-15 12:00:47 UTC), `dpl_DPQKrMyQWaZ5XDgkJSdo47Jks4X2` (`47e3932`, 2026-10-14 11:46:54 UTC), and the preview builds for `r0-global-readiness` and `r0-1-truthfulness`. Commits on the production branch whose message contains `[deploy]` build to `READY` (for example `dpl_A9hhZtPFimf3dTL6kvTBT5i4HHp9`, `05e107d`, 2026-10-15 12:01:11 UTC, 24 seconds after the cancelled merge commit).
- So the rule is an Ignored Build Step on the Vercel project that checks the commit message, and it applies to preview branches as well as production. The step's command is not in the repo or in the project API response. UNVERIFIED: read it in Vercel, Settings, Git, Ignored Build Step.

## What builds the 04:30 UTC rebuild

- Schedule: pg_cron job `collector-daily` at `30 4 * * *` (`supabase/migrations/0005_collector_schedule.sql` line 22) calls `/api/cron/daily` (`src/app/api/cron/[job]/route.ts`), which runs `expire()` and `publish()`.
- `publish()` posts to the deploy hook when listings changed since the last rebuild, or when the last rebuild is more than 20 hours old (`src/lib/collector/pipeline.ts` lines 269 to 271), so in practice it fires every day.
- Evidence it runs: production deployments were created at 04:30:12 UTC on 2026-10-15 (`dpl_2VhueXsSKfJzLcn9uymy5samXZHc`, commit `689320e`, then the production head) and on 2026-10-16 (`dpl_9r6HqfgBF18zVkKjbX686apgNVaK`, commit `05e107d`, the production head). Both carry a `[deploy]` message. The records report `source: git`.
- Which commit a rebuild uses: the records show the production branch head each time. The hook's own target branch is not visible in the repo or the project API response. UNVERIFIED: check Settings, Git, Deploy Hooks in Vercel.
- What the rebuild changes: it regenerates the catalogue (`prebuild`), so listings that passed their deadline drop out and collected rows are merged (`docs/DAILY-OPPORTUNITIES.md`).

## If the branch head commit does not contain `[deploy]`

- No Vercel record shows a 04:30 rebuild while the head lacked `[deploy]`, so the outcome is UNVERIFIED. Two possibilities:
  1. The Ignored Build Step also applies to the hook build (the 04:30 builds report `source: git`, like push builds). The rebuild is then `CANCELED`, production keeps serving its last `READY` deployment, and expiry and new listings stop reaching the site until a head with `[deploy]` exists.
  2. The hook bypasses the step. The rebuild then deploys the unreleased head silently at 04:30 UTC.
- Either way the safe rule is the same: the head of the production branch must always be a commit whose message contains `[deploy]`.

## Other deploy facts that matter for R0 to R0.2

- `/pricing` is prerendered and `paymentsLive()` reads `PAYSTACK_SECRET_KEY` (`src/lib/payments.ts`). On Vercel an environment variable is fixed per deployment, so changing the key needs a redeploy.
- Preview deployments have no Paystack key (owner statement in the R0 brief; not checked here). A `sk_test_` key opens checkout only when `VERCEL_ENV` is not `production` (`src/lib/payments.ts`).
- Production deployment records show `isRollbackCandidate: true`, so earlier production deployments such as `dpl_9r6HqfgBF18zVkKjbX686apgNVaK` (`05e107d`) can be promoted back.

## Checklist: releasing R0, R0.1 and R0.2

1. Owner sign-off first: legal review of the Terms 1.2 and Refund Policy 1.2 wording (R0.1-1), confirmation that the 7-day refund is honoured, the homepage and site titles (R0.1-2), and whether the production Paystack key is live (`src/lib/payments.ts`).
2. CI is green on the exact head of `r0-2-claims` (`.github/workflows/ci.yml`).
3. Merge `r0-2-claims` into `claude/modest-pascal-y5o1bu`. It contains R0 and R0.1, so no separate merges are needed. Confirm with `git merge-base --is-ancestor 7d56d54198bc496312f5c4a38fc60f692cb98598 r0-2-claims`.
4. Make sure the final commit on the production branch has `[deploy]` in its message. A merge commit without it is cancelled (`dpl_CC2QLCaYpmHd5K7bXWGyTC3iqG2Y`). Use a closing commit in the style of `chore: close M10 and deploy approved release [deploy]` (`05e107d`).
5. Do not push any later commit without `[deploy]` while the release is live.
6. Confirm in Vercel that the new production deployment is `READY` and its `githubCommitSha` is the head.
7. Smoke checks on production: `/pricing` shows the state `paymentsLive()` implies, `/methodology` exists, `/sitemap.xml` is the only sitemap in `/robots.txt`, `node scripts/verify-sitemap.mjs https://providia.app`, and the Terms and Refund pages show version 1.2 and 16 Oct 2026.
8. At the next 04:30 UTC, confirm a second production deployment of the same commit appears (the daily rebuild). If it is `CANCELED`, record that the hook obeys the Ignored Build Step and keep `[deploy]` on the head.
9. Search Console: nothing to resubmit; `/sitemap.xml` is the submitted sitemap.
