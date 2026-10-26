# Integration changes requested by the accessibility and performance audit

Shared files this workstream did not edit. Apply as written.

## 1. next.config.ts: let a CDN cache the public index pages

`/learn`, `/learn/paths`, `/skills`, `/careers`, `/providers` are dynamic only because they read `?page=` and filters. Their HTML is identical for every visitor (no cookies, no session), but Next answers `Cache-Control: private, no-cache, no-store`. Add to `headers()` (verified on a production build: the header is emitted for these paths and for `?page=2`, and NOT for `/learn/<course>`, which is per-learner on the lesson pages):

```ts
{
  source: "/:path(learn|skills|careers|providers|learn/paths)",
  headers: [{ key: "Cache-Control", value: "public, max-age=0, s-maxage=300, stale-while-revalidate=3600" }],
},
```

## 2. Playwright config / CI: run the new specs

- `tests/a11y-new-surfaces.spec.ts` (axe, WCAG 2.2 AA + best-practice) and `tests/a11y-interaction.spec.ts` (keyboard, reflow, target size, reduced motion) run against a production server in the `desktop` project. They set their own viewports.
- Start that server with `A11Y_HARNESS=1 NEXT_PUBLIC_DEMO_MODE=1` so `/a11y-harness` (an env-gated test page that mounts the lecturer panel, the scored checkpoint form and the assessment form with static props) answers. Without the variable the harness tests skip (they say why) and everything else still runs.

## 3. Foundation bundle (not fixed here, needs an owner)

Every route ships a 338 kB gzipped (1.2 MB raw) shared first-load floor. See docs/A11Y_PERF_AUDIT.md section 5.
