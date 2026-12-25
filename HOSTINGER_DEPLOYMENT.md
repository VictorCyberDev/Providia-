# Hostinger deployment

Providia is a full-stack Next.js application. Deploy it as a **Node.js Web App** in Hostinger hPanel. Do not deploy it as a static website or PHP-only application.

## Application settings

| Setting | Value |
|---|---|
| Domain | `providia.app` |
| Git repository | `https://github.com/VictorCyberDev/Providia-` |
| Production branch | `claude/modest-pascal-y5o1bu` |
| Application root | `./` |
| Runtime | Node.js 22.x or newer |
| Package manager | npm |
| Build command | `npm run build` |
| Output directory | `.next` |
| Start command | `npm run start` |

The repository includes `.nvmrc` and declares `engines.node >=22.0.0`. Confirm the selected Node version in hPanel; the repository cannot change an already-created Hostinger runtime selection by itself.

## Required application configuration

Set production environment variables in hPanel. Use the actual project values from the secure deployment configuration; never commit secrets.

- `NODE_ENV=production`
- `NEXT_PUBLIC_SITE_URL=https://providia.app`
- `NEXT_PUBLIC_DEMO_MODE=0`
- `NEXT_PUBLIC_SUPABASE_URL=https://lspjcibznfeqvwoqpquz.supabase.co`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `DISCOVERY_AI_TRAINING=disallow`
- `PARTNER_OUTREACH_SEND=0`
- `BRIEFING_SEND=0`

Other variables defined by `.env.example` and their purpose:
- `NEXT_PUBLIC_CONTACT_DOMAIN`, `NEXT_PUBLIC_COMPANY_LEGAL_NAME`, `NEXT_PUBLIC_COMPANY_ADDRESS`: public company and policy details.
- `GROQ_API_KEY`: server-side Groq API key required by the daily `/api/cron/intelligence` growth-intelligence job. Keep it private; the job returns a `not_configured` failure if it is missing. `GROWTH_GROQ_MODEL` is optional and defaults to `openai/gpt-oss-20b`.
- `GROWTH_OPERATOR_TOKEN`: long random server-side token (at least 32 characters) for the external growth operator; leave unset if that operator is not configured.
- `CRON_SECRET`: long random server-side secret (at least 32 characters) for scheduled endpoints and unsubscribe-link signing. Configure the matching secret in the scheduler that calls the app.
- `INDEXNOW_KEY`: optional 8–128 character key; leave unset if IndexNow is not configured.
- `DISCOVERY_ENTITIES`: optional public discovery entity-type allowlist; leave unset to use the application's default.
- `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`: optional distribution integration credentials; leave unset unless intentionally enabled.

Add the server-side Supabase service-role key only if deployed server-side routes require it. Store it as a secret in hPanel; never expose it through a `NEXT_PUBLIC_*` variable. Configure payment, email, OAuth, storage, and other integration secrets only when the corresponding integration is enabled and verified. Never enable outreach or briefing sends without approved credentials, consent/suppression handling, and a verified sender.

## Git deployment and release

1. Connect the repository in hPanel and set the production branch to `claude/modest-pascal-y5o1bu`.
2. Confirm Hostinger Git deployment is configured to redeploy on pushes to that branch.
3. Confirm Node.js 22.x or newer, environment variables, build command, output directory, and start command.
4. Deploy a tested commit. Inspect the build and application logs in hPanel.
5. Verify the live domain and critical routes before announcing release: `/`, `/opportunities`, `/scholarships`, `/robots.txt`, `/sitemap.xml`, and one verified opportunity detail page.
6. Test authentication, account dashboard, save, and application-preparation journeys.
7. Confirm canonical URLs, robots directives, sitemap entries, JSON-LD, and noindex handling for unverified records.
8. Verify Supabase-backed reads and writes, transactional email, Paystack return/webhook flows, and scheduled jobs using production-safe test accounts and test transactions.

## Scheduled jobs after the Hostinger move

- The 22 existing Supabase pg_cron jobs remain active. Their shared `private.call_collector` dispatcher calls `https://providia.app/api/cron/<job>` with the vaulted `collector_cron_secret`; their latest recorded runs all succeeded on 25 December 2026.
- Added a 23rd job, `growth-intelligence`, at 05:30 UTC daily (06:30 Africa/Lagos), preserving the former Vercel Cron cadence. It calls `private.call_collector('intelligence')`, which targets `https://providia.app/api/cron/intelligence` and reuses the existing Vault secret. The first scheduled execution is the runtime verification; no manual LLM run was triggered during the migration.
- `.github/workflows/growth-intelligence.yml` is retained as a manual `workflow_dispatch` fallback only. Do not add a GitHub schedule while Supabase pg_cron owns the production schedule.
- The obsolete `vercel.json` Vercel Cron declaration has been removed so the Hostinger production stack has one owner for this schedule.

## Operational notes

- Supabase remains the database and backend.
- Keep the production domain's DNS and email records intact when changing hosting.
- A connected GitHub repository does not prove successful deployment. Verify the actual Hostinger deployment and runtime logs.
- Do not copy production secrets into GitHub Actions logs, source files, or public build variables.
- Roll back to the last known-good commit through Hostinger's Git deployment if a release fails its smoke tests.
- This guide records the intended configuration; it does not claim that a deployment has run or that current hPanel settings have been independently verified.
