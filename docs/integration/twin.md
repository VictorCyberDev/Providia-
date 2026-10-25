# Integration notes: Career Twin, Mission Control, navigation (M17)

For the orchestrator. Shared files this workstream does not own, and what it changed inside the allowed shared files.

## 1. `next.config.ts`: file tracing (required in production builds)

Home (`/app`) and the Twin page now read the course catalogue, interview sets and (for the Today teaser) simulations on the server. Add:

```ts
const twinFiles = [...courseFiles, ...simulationFiles, ...interviewFiles];
// inside outputFileTracingIncludes:
"/app": twinFiles,
"/app/twin": twinFiles,
```

Without it a production build can render Home with an empty catalogue. Development is unaffected.

## 2. Migration

`0092_twin_events.sql` (range 0092-0095; 0093-0095 unused): `public.twin_events`, a `security_invoker` view over `learner_evidence`, `learn_lesson_progress`, `learn_enrollments`, `learn_course_completions`, `launch_interview_sessions`. Additive, stores nothing, rollback comment at the top (`drop view public.twin_events`). Proven on a fresh database with `scripts/rehearse-migrations.sh`; RLS test `tests/sql/twin-events.sql`.

## 3. Behaviour changes inside allowed shared files

| File | Change |
| --- | --- |
| `src/components/shell/nav.ts` | Tabs are now Home, Explore, Learn, Career, Me. Exports `tabOf`, `sidebarActive`, `WORKSPACE_NAV`, `HOME_LINKS`, `APP_ROUTES`. The old Funding and Vault tabs moved under Home (see `docs/TWIN.md`). |
| `src/components/shell/AppShell.tsx` | Sidebar has a second "Workspace" group. |
| `src/components/web/SiteHeader.tsx` | Now a server component; the interactive header is `src/components/shell/PublicHeader.tsx`. `PUBLIC_NAV` is gone (nothing else imported it). |
| `src/components/web/SiteFooter.tsx` | Product column built from `publicNav()`; Partners added under Company. |
| `src/components/home/derive.ts` | Adds `nextBestActionDetailed`; `nextBestAction` keeps its behaviour. |
| `src/app/globals.css`, `design/tokens-product.css` | Additive tokens, utilities and keyframes only. |

## 4. For other workstreams

- **Launch:** the `set_goal` action's `href` is `/app/learn`, which has no role chooser; the Twin sends it to `/app/career`. Consider changing it in `src/domain/launch/nba.ts` and the Launch dashboard link.
- **Discovery:** Opportunities, Learn and Careers links in the public header and footer appear only when `programme`, `course` and `career` are live in `DISCOVERY_ENTITIES`. Turning those types on also turns the links on.
- **Any new `/app/<folder>`:** add its prefix to `TAB_PATHS` in `src/components/shell/nav.ts` and, if it is not a tab, a link to `HOME_LINKS` (two taps). `tests/unit/twin-nav.spec.ts` fails if a folder under `src/app/app` has no tab.
- **Me page** (`src/app/app/me/page.tsx`, not owned): it is the route to Invite, Privacy, Security, Plan, Goals, tools, Help and What's new; the manifest assumes those links stay.

## 5. Running the e2e specs

`tests/twin-home.spec.ts` sets its own viewports (desktop 1280 and phone 375), so it runs in the `desktop` project. Against a dev server: `PW_BASE_URL=http://localhost:3101 NEXT_PUBLIC_DEMO_MODE=1 npx playwright test tests/twin-home.spec.ts --project=desktop`. In a worktree, Turbopack refuses a symlinked `node_modules`; a temporary `turbopack: { root }` in `next.config.ts` was used and reverted before committing.

## 6. Environment

No new variables. Personal sections need accounts (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`); without them Home shows those sections as unavailable and everything on the device still works.
