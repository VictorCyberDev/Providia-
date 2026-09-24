# Providia: Phase 1 build plan

> **Source gap.** The brief asked us to read `docs/PRODUCT-SPEC.md` and `design/*`
> (tokens, design system, motion system, consent state map, requirements matrix,
> launch checklists, logo SVGs). **None of those files were in the repository or
> any linked source when this was built.** Everything below comes from the
> written brief. Every assumption is listed in `docs/PRODUCT-RULES.md`. When the
> canonical files turn up, reconcile them against that document first.

## Stack
- Next.js 16 (App Router, Turbopack), TypeScript strict, React 19.
- Tailwind CSS v4. Tokens live in `design/tokens.css` as CSS variables, mapped with `@theme inline`.
- Framer Motion for UI motion. GSAP + ScrollTrigger only on the landing scroll story, loaded with dynamic `import()`.
- Lucide icons, Inter via `next/font` (self-hosted at build time), libphonenumber-js, Zod.
- No third-party scripts, analytics, ads or CDNs.

## Demo mode (`NEXT_PUBLIC_DEMO_MODE=1`, on by default)
- All state is in `localStorage` (`src/lib/store.ts`) and IndexedDB (Vault files).
- Every integration sits behind an interface in `src/services/types.ts`: auth, email, db, ai, storage, geo.
  Only the demo implementations exist (`src/services/demo/*`). They are wired up in `src/services/index.ts`, where Phase 2 swaps in real adapters by env var.
- Country: `src/proxy.ts` copies `x-vercel-ip-country` into a `pv_country` cookie. The IP is never read or stored.
- Sample content is in `src/data/*`: 24 fictional opportunities (3 are scam-pattern warnings), 6 full articles and the requirements matrix JSON.

## Routes
| Area | Routes |
| --- | --- |
| Public | `/` landing, `/pricing`, `/check` (Scam Shield), `/o/[slug]` article + opportunity, `/preferences` (Preference Centre), `/legal/privacy`, `/legal/terms`, `/legal/cookies`, `/legal/ai` |
| Auth | `/signup`, `/login`, `/verify` (email code), `/onboarding` |
| App (shell, no ads) | `/home`, `/explore`, `/saved`, `/applications`, `/applications/[id]`, `/vault`, `/me`, `/me/privacy`, `/me/security`, `/me/notifications`, `/me/plan`, `/tools/cgpa` |
| Admin | `/admin` (fictional numbers, email-quota toggle, maintenance toggle) |
| System | `not-found` (plus a "may have closed" variant for unknown `/o/*`), `error`/`global-error` (500), `/forbidden` (403), `/offline`, `/maintenance`, `/rate-limited`, `/payment-failed` |
| PWA | `/manifest.webmanifest`, `/sw.js`, `/robots.txt` (disallow all), `/api/geo` |

## Components (`src/components`)
- `ui/`: Button, IconButton, Card/Group, Badge/SampleTag, TextField/TextArea/SelectField, Switch, Segmented/Chip, Sheet (bottom sheet ↔ dialog), Toast, Skeleton/StateView, ListRow, ProgressRing, Logo, PageHeader.
- `shell/`: AppShell (tab bar on phones, sidebar on desktop), QuickPanel (One UI-style tiles), OfflineBanner, DemoRibbon, ThemeScript, PrefsSync, SWRegister.
- Feature folders: `consent/`, `landing/`, `auth/`, `onboarding/`, `opportunity/`, `scam/`, `applications/`, `vault/`, `me/`, `admin/`.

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
11. System and error pages
12. PWA hardening, Playwright smoke tests, axe checks, screenshot quality loop

## Quality gates
`npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:e2e` (Playwright smoke: both sign-up paths, onboarding, opportunity → article, 404, offline, manifest, service worker), axe-core on key screens, screenshots at 390×844 and 1440×900 in light and dark.
