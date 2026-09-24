# Build brief (shared by every contributor)

You're building part of **Providia**: an AI scholarship platform for students. It's a mobile-first PWA with a desktop layout, running in **DEMO MODE**: all data is client-side and fictional.

## Sources of truth (read before coding your area)
1. **The design canvas** in `design/canvas/*.dc.html` is the spec. It holds real screen designs with exact inline styles.
   - Plain-text copy of every board: `design/canvas-text/<Board>.txt`
   - The designer's "Self-critique → fixes" notes, **which are requirements**: `design/canvas-text/_notes.txt`
   - Grep the `.dc.html` for exact sizes, colours, radii and copy. Match the copy word for word unless a rule below overrides it.
   - Board index: `design/canvas/canvas.json` (titles and pages).
2. The Foundations boards: `DesignSystem`, `Motion`, `ConsentMap`, `Matrix`, `Checklists`, `SiteStructure`.
3. `docs/PRODUCT-RULES.md` (non-negotiables) and `docs/BUILD-PLAN.md` (routes and ownership).

## Non-negotiable rules
- **Email-only codes.** There is no SMS or WhatsApp anywhere, for any purpose. The phone number is **required but never verified** and is never used to log in. Show the "Not verified" chip and the "Why we ask" sheet.
- **Passwords are the default login.** Email codes are only for sign-up, new devices and forgotten passwords, because they burn email quota. The demo code is **123456**, and the code screen says so in a demo hint.
- **Country auto-detect** comes from the `pv_country` cookie, which `src/proxy.ts` sets from `x-vercel-ip-country`. Use `services.geo.country()`. Show a "We detected X · Change" chip with a manual sheet when detection fails. Never store or log the IP.
- **No ads in the logged-in app** (`/app/*`), sign-up, consent flows, forms, or next to Warning or scam content. Public articles and hubs get **labelled "Advertisement" placeholders with reserved heights** (CLS 0) and **no ad code**. Sizes: mobile 250px after "Who it's for"; desktop 280px in-article and 600px in the sidebar under the TOC; hubs 90px.
- **Unbundled consent.** Cookie consent (the device) and account consent (the person) are separate layers.
  - Reject all and Accept all are **identical secondary buttons**, and Manage has the same weight.
  - Nothing optional runs before a choice is made.
  - Optional sign-up toggles are collapsed, all off, and never block the button.
  - Log every change with its timestamp, policy version, region and UI variant (`actions.setAccountConsent` / `actions.setCookieConsent`).
- **Scam Shield.**
  - Warning listings lead with plain reasons and have **no Apply button**.
  - The checker shows which of the 6 signs matched and says "Automated checks can be wrong".
  - Red is only for Warning. The safety rule itself is calm green.
- **Honest AI authorship.**
  - The AI asks 3 personal questions first.
  - Show the "You review before submitting" cue.
  - "Use this draft" only saves. Submission happens on the official portal, and the user confirms it.
  - Letters are drafts **for the referee** to edit and sign. Show the "Don't sign on their behalf" warning.
  - Articles carry "Researched with AI assistance and reviewed by [Editor name]".
  - All AI output in demo mode is canned and streamed (`services.ai`), and labelled as a sample.
- **Fictional data only.** The canvas mentions real programmes and organisations (Chevening, DAAD, Imo State, Lagos State, Commonwealth, canada.ca). **Never use real organisation or programme names.** Use the fictional replacements in `src/data/opportunities.ts`:
  - Imo State Bursary → **Crestfield State STEM Bursary**
  - Chevening → **Albion Global Master's Award 2027/28**
  - DAAD → **Rhine Development Postgraduate Scholarship**
  - Lagos State Tech Bursary → **Harbourline Tech Bursary**
  - Commonwealth Master's → **Meridian Commonwealth-style Master's**. Better: **Meridian Master's Fellowship**.

  Use `example.org`/`example.com` URLs, and label every record "Sample".
- **Money and prices.** Show `[PRICE]` placeholders; the currency comes from the detected country. Payments are simulated and there is a payment-failed state.
- **Voice.** Calm, specific and blame-free: "That code didn't match", not "Invalid OTP". One primary action per screen, sitting in the bottom third on mobile.

## Stack and conventions
- **Next.js 16 App Router** (Turbopack). Params and searchParams are Promises (`const { slug } = await params`). Middleware is now `src/proxy.ts`. If an API looks unfamiliar, read `node_modules/next/dist/docs/`. Use `"use client"` only where needed. Pages under `/app/*` are client-rendered from the local store.
- **Tailwind v4** with token classes (see `src/app/globals.css` `@theme`):
  - Colours: `bg-bg`, `bg-surface`, `bg-surface-2`, `bg-surface-3`, `text-ink`, `text-ink-2`, `text-ink-3`, `border-line`, `bg-accent`, `text-accent-ink`, `bg-accent-soft`, `text-accent-soft-ink` (= "accent text", links), `bg-warning-soft`, `text-warning`, `bg-danger-soft`, `text-danger`, `bg-info-soft`, `text-info`, `bg-glass`
  - Shadows: `shadow-1` (card), `shadow-2` (float), `shadow-3` (sheet), `shadow-accent`
  - Radii: `rounded-sm` 12, `rounded-md` 16, `rounded-lg` 22 (cards), `rounded-xl` 28 (sheets)
  - `.glass`, `.tabular`, `.pb-safe`/`.pt-safe`, `.skeleton`

  Never hard-code hex colours. Dark mode is automatic through tokens (`[data-theme=dark]`).
- **Type scale (Design System).**

  | Style | Size / line | Weight |
  | --- | --- | --- |
  | Display | 56/60 | 740 |
  | Large title | 34/40 | 720 |
  | Title 1 | 28/33 | 720 |
  | Title 2 | 22/28 | 700 |
  | Headline | 17/22 | 650 |
  | Body | 17/24 | 400 |
  | Callout | 15/21 | 450 |
  | Footnote | 13/18 | 500 |
  | Caption | 11/14 | 600, uppercase |

  Use `tabular` for numbers.
- **Components** (`src/components/ui`):
  - `Button` (variants `primary|secondary|soft|text|ghost|quiet|danger`, sizes `lg` 54px default / `md` 44 / `sm` 40; supports `href`, `icon`, `loading`, `block`) and `IconButton` (label required)
  - `Card`, `Group` (grouped list), `ListRow`
  - `Badge`, `SampleTag`
  - `TextField`, `TextArea`, `SelectField` (54px, radius 16)
  - `Switch`, `Segmented`, `Chip`
  - `Sheet` (bottom sheet on phones, dialog on md and up, focus trap, drag to dismiss)
  - `toast()` + `Toaster`
  - `Skeleton`, `StateView` (empty/error/offline/success)
  - `ProgressRing`, `PageHeader`, `LogoMark`/`Wordmark`

  Opportunity pieces live in `src/components/opportunity/`: `OpportunityCard`, `OpportunityCardSkeleton`, `TrustBadge`, `DeadlineChip`, `daysLeft`, `useMatch`.
- **State** (`src/lib/store.ts`):
  - Read with `useStore(selector)`, where the selector is defined **at module scope** and returns raw slices (derive with `useMemo`).
  - Write with `setState(s => ({...s, ...}))` or `actions.*`.
  - `useHydrated()` gates client-only UI.
  - The sample persona seed is `src/lib/demoSeed.ts` (`/demo?seed=chidera`).
  - You may add **optional** fields or new actions to the store. Don't rename or remove existing ones.
- **Services** (`src/services`): `services.auth|email|db|ai|storage|geo`. Only the demo implementations exist. Never call `fetch` to third parties.
- **Motion** (`src/lib/motion.ts`, `design/canvas-text/Motion.txt`):
  - Use `spring.*`, `fadeUp`, `stagger()`, and `useCalmMotion()`/`useVariants()` to respect reduced motion.
  - Only `transform` and `opacity` animate.
  - Press feedback is scale 0.97.
  - Tabs cross-fade and pushes slide 24px.
- **Haptics**: `haptic("tap"|"select"|"success"|"warning"|"error")` from `src/lib/haptics.ts`. Warning triple-pulse fires on a scam warning, success double-pulse on submit.
- **Icons**: `lucide-react` at `strokeWidth={1.8}`, with `aria-hidden` on decorative icons.
- **Accessibility**:
  - WCAG 2.2 AA; targets ≥ 44px (primary 54).
  - Real `<button>`, `<a>`, and `<label>` + input.
  - `aria-label` on icon-only buttons; `aria-live` for streamed AI text and for errors.
  - Visible 3px focus ring (global).
  - No information by colour alone.
- **Every list and data view has five states**: loading (skeletons that match the layout), empty (say why, then offer one next step), error (retry), offline (`useOnline()` from `src/lib/useOnline.ts`), and success.
- **Performance.** Keep initial JS lean: dynamic-import heavy things (GSAP only on the landing page). There must be no layout shift: reserve heights and use `next/font` (Inter is already loaded).

## Working rules
- **Only edit files in your ownership list** (in your task prompt). Beyond that, you may make *additive* edits to `src/lib/store.ts`, `src/services/*`, `src/data/index.ts`, `src/data/types.ts` (optional fields only) and `src/app/globals.css` (new utilities only). Mention every shared-file change in your final report.
- **Do not** run `next build`, start another dev server, `git commit`, `git push`, or install packages without saying why in your report.
- A dev server is already running at **http://localhost:3000** with hot reload. Use it.
- Typecheck with `npx tsc --noEmit`. Other people's in-progress files may error; only fix errors in your own files. Lint with `npx eslint <your dirs>`.
- **Quality loop (mandatory for each screen you build):**
  1. Screenshot with `node scripts/shot.mjs <routes...> --seed chidera|signedout --out shots/<area>`. Add `--only mobile` or `--theme dark` to iterate faster. Use `--consent none` to see the cookie banner.
  2. Look at the PNGs with the Read tool.
  3. Critique them as a sceptical UX reviewer: 3-second clarity on a cheap phone, tap count, clutter, all five states, trust for sensitive data, consent clarity, and dark mode that's tuned rather than inverted.
  4. Fix the 3 biggest flaws.
  5. Re-shoot once to confirm.

  Check both 390×844 and 1440×900, in light and dark.
- End with a short report:
  - files created or changed
  - routes built
  - what's simulated
  - known gaps
  - any shared-file edits
