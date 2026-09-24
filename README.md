# Providia

**Scholarships that fit you. Help to win them.** Providia is an AI scholarship platform for students. It finds opportunities you qualify for, keeps your documents safe, checks listings for scams, and helps you write applications in your own voice.

This repository is **Phase 1**: the complete front end as a mobile-first, installable PWA with a desktop layout, running in **demo mode**.

> **Demo build, sample data.** Every scholarship, organisation, person, price and admin number here is fictional. Nothing about real people is stored on a server. All pages are `noindex`.

## What's in it
- **Public web:** landing (logo cold open + GSAP scroll story), country hubs, articles with reserved ad placeholders, Scam Shield checker (`/check`), pricing, and 10 policy pages built on one legal template.
- **Sign up and log in:** Google (simulated chooser) or email + password, email-only verification codes, email-quota states, new-device checks, password reset, and an under-18 guardian flow.
- **Onboarding** driven by the Requirements Matrix (country + level decide the questions), plus a CGPA calculator.
- **The app** (`/app`, no ads):
  - Home with next best action
  - Explore with filters
  - In-app articles with a "Why 94%" match explanation
  - Applications workspace with AI drafting (asks first, you review), recommendation letter builder
  - Secure Vault
  - Routines, Quick Panel, notifications
  - Privacy dashboard (consents, history, download, delete), security, plan and checkout
- **Admin:** overview and operations dashboards, plus hidden demo toggles.
- **System pages:** 404 (with a "may have closed" variant), 500, 403, session expired, offline, maintenance, too many attempts, payment failed.

The design source of truth is the Providia design canvas, mirrored in `design/canvas/` (text in `design/canvas-text/`). See `docs/PRODUCT-SPEC.md`, `docs/BUILD-PLAN.md` and `docs/PRODUCT-RULES.md`.

## Demo mode
`NEXT_PUBLIC_DEMO_MODE=1` (default):
- **Persistence:** all state lives in `localStorage`, and Vault files in IndexedDB, in your browser only.
- **Email codes:** the verification code is always **123456**, and the screen says so.
- **Google sign-in:** simulated account chooser; no OAuth.
- **AI:** drafting and Ask stream canned sample responses.
- **Country:** detected from Vercel's `x-vercel-ip-country` header into a `pv_country` cookie. The IP is never stored or logged. Locally there's no header, so you pick your country manually.
- **Demo tools:** `/demo` lets you explore as the sample persona "Chidera" or reset. `/admin` → Demo controls simulates email-quota states and maintenance mode.

Every integration sits behind an interface in `src/services/types.ts` (auth, email, db, ai, storage, geo) with a demo implementation in `src/services/demo/`. Phase 2 swaps in real adapters in `src/services/index.ts`.

## Run it
```bash
npm install
npm run dev            # http://localhost:3000
npm run typecheck
npm run lint
npm run build && npm start
npm run test:e2e       # Playwright (uses installed Chromium)
node scripts/shot.mjs /app /app/explore --seed chidera --out shots/check   # screenshots
```
Node 20.9+ is required.

## Environment variables
| Name | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_DEMO_MODE` | `1` | Demo mode (client-side data, simulated auth, AI and email). |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Canonical base URL for metadata. |

No secrets are needed in Phase 1. Never commit `.env*` files; `.env.example` is the only exception.

## Deploy (Vercel)
1. Import the repo in Vercel as a Next.js project.
2. Set `NEXT_PUBLIC_DEMO_MODE=1` and `NEXT_PUBLIC_SITE_URL=https://<your-domain>`.
3. Deploy to production. For a public demo, keep Deployment Protection off for the production domain only.

## PWA
- `app/manifest.ts` provides the manifest: standalone, theme `#0A7A5A`, 192/512 icons plus maskable versions generated from `design/app-icon.svg` with `npm run icons`.
- `public/sw.js` is a hand-written service worker. It precaches the shell and `/offline`, falls back network-first for navigation, and caches saved opportunities for offline reading.
- There's an install prompt pattern in the Quick Panel, safe-area handling, and `navigator.vibrate` haptics on Android.
- The web-push UI exists but sends nothing in Phase 1.

## Licence
Private. Inter (OFL) and Lucide (ISC) are used under their licences.
