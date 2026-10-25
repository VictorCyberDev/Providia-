# Integration changes for the orchestrator (workstream: graph, M25)

## 1. Turn the pages on

The pages answer 404 until their entity types are live in the discovery switch. Set, in Vercel and in any environment you test against:

```
DISCOVERY_ENTITIES=+career,+skill,+competency,+path
```

That is additive to the default (`opportunity,programme,change,guide`). If the learn workstream's course pages are also live, use `+course,+career,+skill,+competency,+path` so path markup and relationships include the authored courses. For local runs `DISCOVERY_ENTITIES=all` works too. Nothing else changes: sitemaps, feeds, the public API and the relationship links pick the types up automatically.

Run the browser spec against a server started with that value:

```
DISCOVERY_ENTITIES=+career,+skill,+competency,+path NEXT_PUBLIC_DEMO_MODE=1 npx next dev -p 3417
PW_BASE_URL=http://localhost:3417 npx playwright test tests/graph-pages.spec.ts --project=desktop --project=mobile-chromium
```

## 2. next.config.ts: trace the content these pages read

`outputFileTracingIncludes` already covers `/careers/**`, `/careers`, `/skills/**` and `/learn/**` with `./content/courses/*.json` and `./content/paths/*.json`. The graph pages also read the curriculum matrix and per-school plans (`content/courses/_matrix/*.json`) and the mastery content (`content/simulations/**`). Without them a deployed page silently shows no planned courses and no projects/simulations/assessments (it degrades, it does not fail). Add:

```ts
const graphFiles = [...courseFiles, "./content/courses/_matrix/*.json", ...simulationFiles];
// in outputFileTracingIncludes:
"/careers": graphFiles,
"/careers/**": graphFiles,
"/skills": graphFiles,
"/skills/**": graphFiles,
"/competencies/**": graphFiles,
"/learn/paths": graphFiles,
"/learn/paths/**": graphFiles,
```

(`/learn/**` already traces `courseFiles`; keep it but extend it to `graphFiles` for the same reason.)

## 3. Navigation

Link the new indexes from the public header or footer once the types are live: `/careers`, `/skills`, `/learn/paths`. I did not touch `SiteHeader`/`SiteFooter` (not owned). Link only when live; the pages 404 otherwise.

## 4. Optional: keep thin pages out of machine surfaces

`verdictFor` and `THIN_PAGE_MIN` (`src/components/web/graph/model.ts`) decide when a page is `noindex`. Sitemaps and the public API list every live entity. Today no entity is thin (187 of 187 skills, all roles and paths clear the threshold), so there is nothing to exclude. If the framework grows thin entries, have discovery drop entities whose view verdict is not `ok`.

## 5. Local dev note

Turbopack refuses a symlinked `node_modules` ("points out of the filesystem root"), and the webpack fallback fails on `node:crypto` in `src/lib/errors.ts`. To run the dev server inside a worktree I added `turbopack: { root: "/home/user/Providia-" }` to `next.config.ts` temporarily and reverted it before committing. Nothing to apply.
