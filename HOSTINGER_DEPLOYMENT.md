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
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` or the project's current Supabase publishable key
- `DISCOVERY_AI_TRAINING=disallow`
- Keep outreach/briefing features disabled unless their production credentials and authorization are configured.

Add the server-side Supabase service-role key only if deployed server-side routes require it. Store it as a secret in hPanel; never expose it through a `NEXT_PUBLIC_*` variable. Configure payment, email, OAuth, storage, and scheduled-job secrets only when the corresponding integration is enabled and verified.

## Git deployment and release

1. Connect the repository in hPanel and set the production branch to `claude/modest-pascal-y5o1bu`.
2. Confirm Hostinger Git deployment is configured to redeploy on pushes to that branch.
3. Confirm Node.js 22.x or newer, environment variables, build command, output directory, and start command.
4. Deploy a tested commit. Inspect the build and application logs in hPanel.
5. Verify the live domain and critical routes before announcing release: `/`, `/opportunities`, `/scholarships`, `/robots.txt`, `/sitemap.xml`, and one verified opportunity detail page.
6. Test authentication, account dashboard, save, and application-preparation journeys.
7. Confirm canonical URLs, robots directives, sitemap entries, JSON-LD, and noindex handling for unverified records.
8. Verify Supabase-backed reads and writes, transactional email, Paystack return/webhook flows, and scheduled jobs using production-safe test accounts and test transactions.

## Operational notes

- Supabase remains the database and backend.
- Keep the production domain's DNS and email records intact when changing hosting.
- A connected GitHub repository does not prove successful deployment. Verify the actual Hostinger deployment and runtime logs.
- Do not copy production secrets into GitHub Actions logs, source files, or public build variables.
- Roll back to the last known-good commit through Hostinger's Git deployment if a release fails its smoke tests.
- This guide records the intended configuration; it does not claim that a deployment has run or that current hPanel settings have been independently verified.
