# Providia: Phase 1 build plan

**Source of truth:** the Providia design canvas. Its files are mirrored in `design/canvas/` (35 boards: Foundations, Prototype, Landing & public web, Sign up & log in, Onboarding, App, Account/privacy/pay, Admin), with plain text in `design/canvas-text/`. `docs/PRODUCT-SPEC.md`, `design/*.md` and `design/requirements-matrix.json` are derived from it.

## Stack
- Next.js 16 (App Router, Turbopack), TypeScript strict, React 19.
- Tailwind CSS v4, with `design/tokens.css` as CSS variables mapped through `@theme inline`. Light and dark are tuned separately; dark is not inverted.
- Framer Motion for UI. GSAP + ScrollTrigger only on the landing scroll story, loaded with dynamic `import()`.
- Lucide icons (1.8 stroke), Inter via `next/font` (self-hosted at build), libphonenumber-js, Zod.
- No third-party scripts, analytics, ad code or CDNs.

## Demo mode (`NEXT_PUBLIC_DEMO_MODE=1`, on by default)
- **State:** `src/lib/store.ts` (localStorage) plus IndexedDB for Vault files. Nothing personal reaches a server.
- **Integrations:** each sits behind an interface in `src/services/types.ts` (auth, email, db, ai, storage, geo). Demo adapters live in `src/services/demo/*`, and `src/services/index.ts` is where Phase 2 selects real adapters by env var.
- **Country:** `src/proxy.ts` copies `x-vercel-ip-country` into the `pv_country` cookie (fallback `/api/geo`). The IP is never read into storage or logs.
- **Content:** `src/data/*` holds 24 fictional opportunities (3 scam-pattern warnings, 6 with full articles). `design/requirements-matrix.json` drives onboarding.
- **Demo helpers:**
  - `/demo`: explore as the sample persona "Chidera", or reset.
  - Admin → demo controls: email-quota states (`ok|slow|capped|queued`) and maintenance.

## Routes (following the canvas's Site Structure board)
| Area | Routes |
| --- | --- |
| Public web (`(web)` group, marketing header and footer; ads placeholders only here) | `/` landing (cold open + scroll story), `/scholarships`, `/scholarships/[country]` hubs, `/s/[slug]` article, `/check` Scam Shield checker, `/pricing`, legal: `/privacy /cookies /terms /disclaimer /ai-policy /editorial /accessibility /security /refunds /acceptable-use`, company: `/about /contact /advertise /changelog /status`, `/cookie-settings` |
| Auth (`(auth)` group) | `/signup`, `/signup/email`, `/signup/checks`, `/signup/google`, `/signup/link`, `/verify`, `/login`, `/login/password`, `/login/new-device`, `/login/forgot`, `/age`, `/guardian` |
| Onboarding | `/onboarding` (country-driven plan from the matrix, one question per screen) |
| App (`/app/*`, AppShell, **no ads**) | `/app` home, `/app/routines`, `/app/explore`, `/app/s/[slug]` in-app article, `/app/check`, `/app/notifications`, `/app/applications`, `/app/applications/[id]`, `/app/applications/[id]/statement`, `/app/letters/[id]`, `/app/vault`, `/app/vault/[id]`, `/app/me`, `/app/me/privacy` (+ `/history`, `/download`, `/delete`, `/complaint`), `/app/me/security`, `/app/me/notifications`, `/app/help`, `/app/support`, `/app/whats-new`, `/app/plan` (+ `/checkout`, `/receipt`, `/cancel`), `/app/tools/cgpa` |
| Admin | `/admin` (overview), `/admin/ops` (content, trust & safety, privacy ops, demo controls) |
| System | `not-found` + "may have closed" variant for `/s/*`, `error`/`global-error` (500), `/forbidden` (403), `/session-expired`, `/offline`, `/maintenance`, `/too-many-attempts`, `/payment-failed` |
| Platform | `/manifest.webmanifest`, `/sw.js`, `/robots.txt` (disallow all), `/api/geo`, `/demo` |

## Ownership (parallel build)
| Workstream | Owns |
| --- | --- |
| Foundation (lead) | `design/tokens.css`, `src/app/layout.tsx`, `globals.css`, `src/lib/*`, `src/services/*`, `src/components/ui/*`, `src/components/shell/*` (except QuickPanel), `src/components/opportunity/*`, `public/sw.js`, `src/proxy.ts`, manifest |
| Content and docs | `src/data/opportunities.ts`, `src/data/matrix.ts`, `design/requirements-matrix.json`, `design/*.md`, `docs/PRODUCT-SPEC.md` |
| Public web and consent | `src/app/(web)/**` (except `s/`, `check/`), `src/components/web/**`, `src/components/landing/**`, `src/components/consent/**` |
| Auth and onboarding | `src/app/(auth)/**`, `src/app/onboarding/**`, `src/app/app/tools/**`, `src/components/auth/**`, `src/components/onboarding/**`, `src/components/cgpa/**`, `src/services/demo/auth.ts` |
| Discovery and Scam Shield | `src/app/app/page.tsx`, `app/routines`, `app/explore`, `app/s`, `app/check`, `app/notifications`, `src/app/(web)/s/**`, `src/app/(web)/check/**`, `src/components/home/**`, `src/components/explore/**`, `src/components/article/**`, `src/components/scam/**`, `src/components/shell/QuickPanel.tsx` |
| Workspace and Vault | `src/app/app/applications/**`, `app/letters/**`, `app/vault/**`, `src/components/workspace/**`, `src/components/letters/**`, `src/components/vault/**` |
| Account | `src/app/app/me/**`, `app/help`, `app/support`, `app/whats-new`, `app/plan/**`, `src/components/account/**`, `src/components/plan/**` |
| Admin, system and PWA tests | `src/app/admin/**`, `src/app/(system)/**`, `src/app/not-found.tsx`, `src/app/error.tsx`, `src/app/global-error.tsx`, `src/components/system/**`, `src/components/admin/**`, `tests/**`, `playwright.config.ts` |

## Milestones (one commit each)
1. App shell, tokens, dark mode, components, motion system
2. Landing with logo cold open and scroll story
3. Consent banner, Preference Centre, policy pages
4. Auth screens and email-quota states
5. Onboarding, CGPA calculator, Vault
6. Home, Explore, cards, shared-element transition to article
7. Article template, ad-slot placeholders, Scam Shield, `/check`
8. Applications workspace, AI drafting panel, recommendation letter builder
9. Me (privacy, security, notifications, plan) and Quick Panel
10. Pricing and Admin
11. All system and error pages
12. PWA hardening, Playwright smoke tests, axe, screenshot quality loop, deploy

## Quality gates
`npm run typecheck`, `npm run lint` and `npm run build`, plus Playwright smoke tests:
- both sign-up paths
- onboarding
- opportunity → article
- 404
- offline page
- valid manifest
- service worker registered

Also run axe-core on key screens, and take screenshots at 390×844 and 1440×900 in light and dark.
