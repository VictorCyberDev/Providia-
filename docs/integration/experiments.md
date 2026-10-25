# Experiments (M28): integration changes for the orchestrator

Everything below is outside the paths owned by the experiments workstream. **Nothing in it has been applied.**
Design and rules: `docs/EXPERIMENTS.md`.

## 0. Migrations and order

Apply `0080`-`0084` after `0065`-`0069` (they extend the growth tables). `0080` creates the `experiments_owner` role and a guard trigger on
`growth_experiments`; from then on **no writer, including the older `growth_api_record_experiment` growth verb, can start an experiment that is
not pre-registered**. That is intended. Prove on a fresh database:

```
REHEARSAL_DB=exp_m28 PGHOST=/tmp PGPORT=5544 PGUSER=postgres scripts/rehearse-migrations.sh
```

(it replays all migrations, then runs `tests/sql/experiments-core.sql` and `tests/sql/experiments-grants.sql`).

## 1. Environment

No new variable. The operator API reuses `GROWTH_OPERATOR_TOKEN` (at least 32 characters, same rules as the growth API); the sweep reuses `CRON_SECRET`.

## 2. Admin page and navigation

New file `src/app/admin/experiments/page.tsx`:

```tsx
import type { Metadata } from "next";
import { ExperimentsAdmin } from "@/components/experiments/ExperimentsAdmin";

export const metadata: Metadata = { title: "Experiments" };

export default function AdminExperimentsPage() {
  return <ExperimentsAdmin />;
}
```

Add an "Experiments" entry (route `/admin/experiments`) to the admin navigation in `src/components/admin/AdminShell.tsx` next to Insights.
The proxy already restricts `/admin` to `ADMIN_EMAILS`; the API behind it (`/api/experiments/admin`) repeats the same `adminOnly` check and is GET only.

## 3. Cron: guardrail sweep and purge

The sweep evaluates every running experiment and stops it automatically on a breached guardrail, a sample ratio mismatch or corrupt counts. It never ships.
`private.call_collector(p_job)` posts to `/api/cron/<p_job>`, so add this route (new file, exact content):

`src/app/api/cron/experiments/[job]/route.ts`

```ts
import { cronSecretOk } from "@/lib/growth/auth";
import { call, cronRpc } from "@/lib/experiments/db";
import { sweepRunning } from "@/lib/experiments/service";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

async function run(request: Request, { params }: { params: Promise<{ job: string }> }) {
  if (!cronSecretOk(request.headers.get("authorization"))) return new Response("Not found", { status: 404 });
  const { job } = await params;
  if (job !== "sweep" && job !== "purge") return new Response("Not found", { status: 404 });
  const rpc = await cronRpc();
  const result = job === "sweep" ? await sweepRunning(rpc) : await call(rpc, "experiments_api_purge", { p: {} });
  return Response.json({ ok: true, job, result }, { headers: { "Cache-Control": "no-store" } });
}
export const GET = run;
export const POST = run;
```

(`/api/experiments/sweep` in this workstream is the same sweep with the same secret; use either, not both.)

Schedule, as a new migration in the orchestrator's range (not `0080`-`0084`). Not GitHub Actions; `pg_cron` calls the route:

```sql
-- Rollback: select cron.unschedule('experiments-sweep'); select cron.unschedule('experiments-purge');
select cron.schedule('experiments-sweep', '10 * * * *', $$select private.call_collector('experiments/sweep')$$);
select cron.schedule('experiments-purge', '25 5 * * *', $$select private.call_collector('experiments/purge')$$);
```

## 4. The anonymous id cookie `pv_xid` (consent-gated)

SSR assignment for `unit: "anonymous"` experiments needs the same anonymous id on the server render and in the later exposure beacon, without localStorage.
It is **not strictly necessary**, so it must follow the consent model: set it only when the **analytics** category is accepted, and clear it when it is rejected.
A visitor without the cookie is simply not enrolled (they see the default; nothing is logged), which is the honest behaviour before consent.

In `src/components/consent/save.ts` (`saveCookieChoice`), after `actions.setCookieConsent(...)`:

```ts
const has = document.cookie.split("; ").some((c) => c.startsWith("pv_xid="));
if (choices.analytics && !has) {
  const id = crypto.randomUUID().replace(/-/g, "");
  document.cookie = `pv_xid=${id}; Path=/; Max-Age=${60 * 60 * 24 * 180}; SameSite=Lax; Secure`;
} else if (!choices.analytics && has) {
  document.cookie = "pv_xid=; Path=/; Max-Age=0; SameSite=Lax; Secure";
}
```

Also re-run that check on app load when consent already exists (so an existing analytics consent mints the cookie once). The cookie holds a random id only: no email, no user id,
nothing derived from a person. Update the privacy/cookie wording: "If you allow analytics, a random first-party identifier (`pv_xid`) lets us run A/B tests on wording and layout.
It is never combined with your account, is stored only as a one-way hash in test results, and you can remove it by turning analytics off." Add it to the cookie list on the cookies page.
`unit: "user"` experiments use the signed-in user id (hashed per experiment) and need no cookie.

## 5. Using an experiment on a page

```tsx
// server component, only on a route that is already dynamic (the cookie read makes it dynamic)
import { headers } from "next/headers";
import { publicRpc } from "@/lib/experiments/db";
import { getAssignment } from "@/lib/experiments/assign";
import { ExposureBeacon } from "@/components/experiments/ExposureBeacon";

const a = await getAssignment(await publicRpc(), "exp-cta-label", { headers: await headers() }, userIdOrNull);
return a.variant === "benefit"
  ? (<><Cta label="Find my scholarship" /><ExposureBeacon experiment="exp-cta-label" /></>)
  : <Cta label="Start" />;
```

Never call `getAssignment` from a statically cached public page (it would make the page dynamic and hurt crawlability and caching): render the default there.
For a client-observable metric call `trackExperimentMetric("exp-cta-label", "signup_started")` from the click handler.

## 6. Server-side guardrail metrics (owned by other workstreams)

Trust and quality guardrails must be emitted by the code that observes them, using `logMetric` (request with the cookie) or `logMetricForUser` (known user, no browser):

* unsubscribe: in `src/app/api/unsubscribe/**`, after a successful unsubscribe resolve the user id and call `logMetricForUser(await metricRpc(), "<experiment>", "unsubscribed", userId)` for each running user-unit experiment that declares it;
* content reports / complaints: the same call from the report handler;
* source-quality and clarity metrics: from their owning modules.

M28 never reads other tables to infer these, and an experiment whose guardrail metric nobody emits stays `unmeasured` and **can never ship** (by design).

## 7. Deploy checks

`/api/experiments/*` is already `noindex` through the proxy's `/api` rule. No sitemap, robots or layout change is needed. Add `docs/EXPERIMENTS.md` to the docs index if one exists.
