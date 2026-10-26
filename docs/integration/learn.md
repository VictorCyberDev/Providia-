# Integration changes for Learn (M14) that the orchestrator must apply

Learn owns only its own paths. These changes are in files it does not own.

## 1. Ship the course files with the server bundle (`next.config.ts`)

`src/lib/learn/catalog.ts` reads `content/courses/*.json` at runtime with `readFileSync`. On Vercel those files are only present if traced:

```ts
const nextConfig: NextConfig = {
  // ...
  outputFileTracingIncludes: {
    "/learn": ["./content/courses/*.json", "./content/paths/*.json"],
    "/learn/[slug]": ["./content/courses/*.json"],
    "/learn/[slug]/[lessonId]": ["./content/courses/*.json"],
    "/app/learn": ["./content/courses/*.json"],
    "/app/learn/[slug]/assessment": ["./content/courses/*.json"],
    "/app/learn/[slug]/certificate": ["./content/courses/*.json"],
    "/api/learn/progress": ["./content/courses/*.json"],
    "/api/learn/assessment": ["./content/courses/*.json"],
    "/api/learn/certificate": ["./content/courses/*.json"],
  },
};
```

(Do not include `content/courses/_matrix/**`: nothing in Learn reads it at request time.)

## 2. Navigation

- `src/components/shell/nav.ts`: add a Learn entry to `APP_NAV` (for example `{ href: "/app/learn", label: "Learn", icon: GraduationCap, match: (p) => p.startsWith("/app/learn") }`). The tab bar has five slots, so decide whether Learn replaces or joins one of them.
- `src/components/web/SiteHeader.tsx` and `SiteFooter.tsx`: link to `/learn`.

## 3. Sitemap

Add to the sitemap index (not `/verify`, which is private by design and noindexed by the proxy):

```ts
import { allCourses } from "@/lib/learn/source";
// /learn, then for every course: /learn/<slug> and /learn/<slug>/<lessonId> for each lesson
const learnUrls = ["/learn", ...allCourses().flatMap((c) => [`/learn/${c.slug}`, ...c.modules.flatMap((m) => m.lessons.map((l) => `/learn/${c.slug}/${l.id}`))])];
```

`lastmod` can be the course `lastReviewed`. `allSummaries()` gives the thin projection if only course pages are wanted.

## 4. Environment

- `SUPABASE_SECRET_KEY` and the Supabase public URL and key are required for progress, assessments and certificates. Without them Learn stays readable and says tracking is unavailable.
- `LEARN_FIXTURE_DIR` is for tests only. Set it to `tests/fixtures/courses` for the Playwright run; never in production.
- `ADMIN_EMAILS` gates `POST /api/learn/certificate/revoke` (same list as `/admin`).

## 5. Mastery seam: accepted projects

`src/lib/learn/project-status.ts` reads a view that Mastery (migrations 0055 to 0059) or the orchestrator should create, exposing accepted projects only:

```sql
create or replace view public.learn_accepted_projects as
  select user_id, course_slug, course_version from <mastery accepted-project table or query> ;
revoke all on public.learn_accepted_projects from public, anon, authenticated;
grant select on public.learn_accepted_projects to service_role;
```

Until the view exists `isProjectAccepted` returns false (feature-detected through the missing-relation error), so a course with `completion.projectRequired = true` correctly stays incomplete. Any other error makes the status "unknown", which is also treated as not accepted. No change to Learn is needed when the view appears. The certificate flow re-reads the status each time, so acceptance after the assessment still allows issuing.

## 6. Career feedback loop

Learn records `lesson_completed` and `assessment_passed` through `recordEvidence`. For a recompute elsewhere, `src/lib/learn/career-hook.ts` exports `ledgerRecorder` (returns per-skill before and after levels) and the pure `diffLevels` and `levelsFor`. If the Career workstream wants a recompute call after learning events, wrap `ledgerRecorder` or pass a different `EvidenceRecorder` in `src/lib/learn/runtime.ts`.

## 7. Notes

- `/verify/<id>` is covered by the proxy's existing `X-Robots-Tag: noindex` rule for `/verify`. That is intended: certificate pages are not meant for search results.
- The existing `(auth)/verify` page serves `/verify` itself (email code entry); Learn's `(web)/verify/[id]` serves `/verify/<id>`. They do not collide.
- Turbopack refuses a `node_modules` symlink that points outside the project root. In a worktree, a temporary `turbopack: { root }` was used for local runs and reverted; no change is needed for normal checkouts.
