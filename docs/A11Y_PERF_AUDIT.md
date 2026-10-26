# Accessibility (WCAG 2.2 AA) and performance audit of the new surfaces

Date of run: 2026-10-26. Build: `NEXT_PUBLIC_DEMO_MODE=1 npm run build` (Next 16.3.6, Turbopack), served with `next start`. In a worktree Turbopack refuses the symlinked `node_modules`, so a temporary `turbopack.root` override was used and reverted before committing. Courses on disk at the time: 57 in `content/courses` (the real ones, not the fixture). Everything below marked "run" was executed; everything marked "read" was only inspected in code.

## 1. What was tested

| Check | How | Result |
|---|---|---|
| axe-core 4.13, tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice; fail on serious/critical | `tests/a11y-new-surfaces.spec.ts`: 26 public page types (catalogue + filtered catalogue, course, lesson, paths, careers, skills, competencies, today, newsroom, providers, partners, widgets, ambassador, certificate verification, 4 embed widgets) and 15 signed-in pages (/app, twin, career x5, learn x3, launch x2, proof x2, today), each at 375px and 1280px, light and dark = 164 tests | run, all pass after fixes |
| Keyboard, focus, labelling, no trap | `tests/a11y-interaction.spec.ts` (catalogue filters, lecturer panel, checkpoint form, assessment form, interview practice, role chooser, widget pages, skip link, heading order) | run, pass |
| Reflow at 320 CSS px (400% zoom of 1280, and covers 200%) | same spec, 26 public + 11 app pages, no horizontal scroll (code blocks and tables inside their own scroller are allowed) | run, pass after fix |
| Target size (2.5.8: 24px, with the spacing exception implemented; submit buttons 44px on mobile) | same spec at 375px on 37 pages | run, pass after fixes |
| `prefers-reduced-motion` | same spec: no animation over 120ms or infinite on 9 pages, and none when the lecturer opens | run, pass. Code: every CSS animation and transition is collapsed by the global `@media (prefers-reduced-motion: reduce)` block in `globals.css` (and the `data-motion="reduce"` setting); framer-motion in `twin/modules.tsx` goes through `useCalmMotion` | run + read |
| Contrast in both themes | axe `color-contrast` is part of every run above; the dark theme was confirmed applied (data-theme=dark, body rgb(9,13,11)) | run |

Totals of the final run: 257 passed (257 = 164 axe + 93 interaction), 0 failed, 0 skipped, with the harness enabled. Also re-run after the changes: `tests/a11y.spec.ts`, `tests/career-app.spec.ts`, `tests/graph-pages.spec.ts` (56 passed) and the unit specs for corrections, widgets and launch interviews (107 passed). `tsc --noEmit` clean; eslint clean on every changed file.

The signed-in pages render in the DEMO harness (seeded persona; the spec asserts the URL stays on the requested route and `<main>` is visible, so it cannot silently audit the login page).

## 2. Issues found and fixed

| # | Issue | Evidence | Fix (file) |
|---|---|---|---|
| 1 | Scrollable code blocks on /partners/widgets were not keyboard focusable (axe `scrollable-region-focusable`, serious, 4 nodes x 4 variants) | axe | `tabIndex=0` and `aria-label="Code to copy"` on both `<pre>` blocks (`src/app/(web)/partners/widgets/page.tsx`) |
| 2 | Horizontal scroll of 4px at 320px on every web page (header: logo, Log in and the menu button did not fit) | reflow test failed on all 25 public pages | smaller gap below `sm` (`src/components/shell/PublicHeader.tsx`) |
| 3 | Widget "Powered by Providia" and other stand-alone widget links were 19-21px tall (target size) | target test, all 4 embeds | `min-height:24px` and padding on stand-alone widget links (`src/lib/widgets/render.ts`) |
| 4 | Interview practice: after answering, the question changed but focus was lost (the button was disabled while loading) and the feedback appeared inside a freshly mounted `role=status` (often not announced) | focus test failed | focus moves to the new question heading (`tabIndex=-1`); the status region is always mounted; after a failed request focus returns to the submit button (`src/components/launch/InterviewRunner.tsx`) |
| 5 | `<summary>` disclosure controls were 20-21px tall | target test | `min-h-6 py-1` (`InterviewRunner.tsx`, `src/components/launch/OpportunityCard.tsx`) |
| 6 | Opportunity card actions "Start application", "Save" were 40px tall on mobile | target test | `size="md"` (44px) (`OpportunityCard.tsx`) |
| 7 | Provider pages shipped the zod validation library (about 90 kB gzipped) to every visitor because the correction form imported its field list from the server validation module | route-bundle-stats: `/providers/[slug]` 429 kB vs 338 kB for the sibling pages | zod-free `src/lib/sources/correction-facts.ts`, re-exported by `corrections.ts`, imported by `src/components/provenance/CorrectionForm.tsx`. After: 340 kB (-89 kB) |

Test-only addition: `src/app/(system)/a11y-harness/page.tsx` answers 404 unless the server runs with `A11Y_HARNESS=1`. It mounts real components (lecturer panel, checkpoint form, assessment form) with static sample props because those only render for a signed-in learner and this environment has no account service. It is inert elsewhere; delete it and the 5 harness tests skip if you prefer not to carry it.

## 3. Verified by reading code (not renderable here)

Signed-in learner states need Supabase accounts and the server key, which this environment does not have. Reviewed in code, and exercised through the harness or through mocked API responses where noted:

- Lesson checkpoint (`Checkpoint.tsx`) and assessment (`Assessment.tsx`): plain HTML forms, one `fieldset` and `legend` per question, radios inside labels with 48px rows, `has-[:focus-visible]` ring, result notice has `role=status aria-live=polite`, review uses ordered lists and text labels in addition to colour. Keyboard behaviour (roving radios, tab order, 44px submit, no pre-selection) run via the harness.
- Lecturer panel (`LecturerPanel.tsx`): toggle has `aria-expanded` and `aria-controls`; focus moves to the labelled textarea on open and back to the toggle on close; Escape closes; non-modal (Tab leaves); errors use `role=alert`; answers append inside an `aria-live=polite` region; offline help is shown. All run via the harness except the answers, which need an account (the panel's signed-out error path is run).
- Interview practice: run with mocked API responses on the real page (label, `aria-describedby` hint, disabled until text, error `role=alert`, focus after answer).
- Role chooser: each card is one named link (stretched `::after`), ring on `focus-within`; run.

## 4. Not fixed, needs a decision (code read, small)

- `TextArea` and the other fields set `aria-describedby` to the error id only when an error exists, dropping the hint (word count) from the description while an error shows (`src/components/ui/Field.tsx`). Shared component, left alone.
- The shared `Button` is `disabled` while `loading`, which makes the browser drop focus to `<body>` whenever a loading button had focus. Fixed locally in the interview runner; the pattern exists wherever `loading` is used. Switching to `aria-disabled` plus a click guard would fix it everywhere but changes a shared component and its existing tests.
- `window.scrollTo({behavior:"smooth"})` in `/app/me/security` ignores the CSS reduced-motion override (outside the new surfaces).
- There is no certificate verification form: verification is the URL `/verify/<id>` (no input to test). `/verify` (singular, the sign-in code screen) is a different, older page.
- axe cannot enter the sandboxed `srcdoc` previews on /partners/widgets (no scripts allowed), so the spec excludes `iframe[sandbox]` there. The same widget HTML is audited directly at `/embed/v1/<widget>` (4 routes, all variants).

## 5. Performance

### 5.1 First-load JavaScript per route (from `.next/diagnostics/route-bundle-stats.json`, gzipped by me chunk by chunk)

Budget in the brief: 200 kB. **Every one of the 145 routes is over it: the smallest is 334 kB.** This is a shared floor, not something the new surfaces added:

| Route group | gzipped first-load JS |
|---|---|
| Server-rendered public pages (/learn, /learn/<course>, /careers*, /skills*, /competencies*, /today*, /newsroom*, /providers, /partners*, /learn/paths*, /verify/<id>) | 338-341 kB, identical to each other: the new pages add about 0 kB of their own JavaScript over the floor |
| /learn/<course>/<lesson> | 341 kB |
| /providers/<slug> | 429 kB before, 340 kB after fix 7 |
| /app/career*, /app/learn* | 368 kB |
| /app/proof*, /app/launch/interviews* | 371-372 kB |
| /app/launch | 423 kB; /app/twin 432 kB; /app 440 kB; /app/today 490 kB |
| /verify (older sign-in code screen) | 476 kB (zod through the auth form validation) |
| /embed/v1/* | 0 kB (server-rendered HTML, no script) |

What the 338 kB floor is (layout-level, so on every page including pre-foundation pages): react-dom about 72 kB, the Supabase client and cookie handling about 60 kB, a chunk with the country list and the opportunities dataset about 46 kB (the shared client store imports `@/data`), framer-motion about 45 kB (toasts and the consent banner), Next client runtime about 70 kB. The biggest wins would be: stop the global store from importing the opportunity dataset, load the consent banner and toaster motion lazily, and load the Supabase client only where an account is needed. These touch the foundation (`src/lib/store`, the root layout) and were not changed here. Measured transfer on a real page load over loopback (`next start`, Chromium at 375px, includes prefetches triggered by visible links): JS 529-533 kB (about 550 kB on the /verify/<id> not-found page), CSS 22 kB, fonts 48 kB (self-hosted Inter via next/font, `display: swap`), images 0 kB, 39-44 requests.

Course, path or framework data in the browser: searched every `"use client"` file for imports of `src/lib/learn/*`, `content/`, `verticals/`, `lib/career/*` and `domain/career/registry`. None found. Client components that import from `src/domain/*` or `src/lib/*` import only pure logic (twin assembly, launch match and next-best-action, mastery state labels, attribution), not curriculum data.

### 5.2 Pagination and projections

- /learn, /careers, /skills, /providers, /learn/paths render 24-ish card pages with `rel=next` and `?page=`; HTML size 10-22 kB gzipped each (13.7 kB for /providers). /newsroom and /today are single static pages (10.5 kB).
- `/api/public/v1/<collection>` is paginated (25 per page, `meta.total_pages`, links), sends `Cache-Control: public, max-age=300, s-maxage=3600, stale-while-revalidate=86400` and an ETag. Careers items are large (about 6.5 kB each, 164 kB per page of 25) but bounded.
- No `<img>` on any of the new surfaces; one self-hosted font family (Inter via next/font, `display: swap`).

### 5.3 Caching

- Prerendered with ISR: /careers/<id> and /learn/paths/<id> (revalidate 1h), /skills/<id> (`s-maxage=3600`), /newsroom and /today (`s-maxage=900`), /competencies (1h).
- /learn, /skills, /careers, /providers, /learn/paths are dynamic (they read `?page=`) and answered `private, no-cache, no-store`. Recommended header in docs/integration/a11y-perf.md section 1 (verified on a build, not applied because next.config.ts is a shared file).
- /learn/<course> and the lesson pages are dynamic and uncached by design: the lesson page reads the learner's session.

### 5.4 Server response time (local single-process `next start`, loopback, production build; curl total time; cold = first request after process start, warm = median of 5; the machine is shared and single-core so treat as order of magnitude)

| Route | cold | warm | body |
|---|---|---|---|
| /skills/<id> (prerendered) | 27 ms | 10 ms | 16.8 kB |
| /careers/<role> (prerendered) | 20 ms | 9 ms | 22.4 kB |
| /learn/<course> | **516 ms** | 37 ms | 22.5 kB |
| /learn/<course>/<lesson> | 65 ms | 37 ms | 20.9 kB |
| /sitemap.xml (index) | **550 ms** | 12 ms | 1.4 kB |
| /sitemaps/entities/career-1.xml | 16 ms | 10 ms | 3.3 kB |
| /api/public/v1 | 18 ms | 10 ms | 1.5 kB |
| /api/public/v1/skills, /careers | 10-15 ms | 9-11 ms | 83 kB, 164 kB |
| /learn, /skills, /careers, /providers, /learn/paths | 38-214 ms | 24-41 ms | 14-20 kB |
| /today, /newsroom | 9-14 ms | 5-6 ms | 10.5-11 kB |

A first run on a fresh process before the audit fixes measured 0.33 s for /careers, 0.24 s for /providers and 0.65 s for /api/public/v1; those were first hits that load the course files and build the in-memory indexes. The cold costs are in the first read of 57 course files (/learn/<course>, /sitemap.xml). With ISR and a CDN in front they are paid once per region per revalidation; they are not per-request costs.

## 6. What could not be tested

- Screen readers (NVDA, JAWS, VoiceOver, TalkBack): no one tested announcement quality. `role=status`, `aria-live` and focus order are asserted structurally only.
- Real devices and real touch: the mobile checks use a 375px desktop Chromium viewport, not a phone. Target sizes are geometry, not finger testing.
- Real network throttling and real CDN: timings are loopback on a shared machine; no Lighthouse, no Core Web Vitals field data, no HTTP/2, no Brotli (the transfer numbers use whatever compression `next start` applies).
- Signed-in server-rendered learner states (progress, scored checkpoint results after a POST, certificate issue and revoke, real lecturer answers, assessment review): need Supabase and the server key. Their markup was reviewed in code and the interactive parts run through the harness or mocked API.
- Operating-system settings: forced-colors (Windows high contrast), text-only zoom, and custom user stylesheets.
- Cross-browser: Chromium only (no Safari, Firefox).
- Content: course lesson prose from the 57 authored courses was audited by sampling one lesson (axe); heading levels and link text were not reviewed for the other courses, which are still being authored.
- Third-party embeds in a real host page (the widget iframe is checked as its own document).
