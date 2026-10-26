/**
 * Anonymous-facing endpoints (M28): POST /api/experiments/exposure and /api/experiments/metric.
 *
 * Narrow by construction: the body names an experiment (and, for metrics, a declared metric key) and NOTHING ELSE. The subject
 * comes from the first-party cookie or the signed-in session, never from the body; the variant is recomputed on the server,
 * so a client cannot claim a variant it was not assigned. Writes are idempotent per (experiment, subject), exposures are logged
 * only for running experiments, metrics only for exposed subjects on metrics the experiment declared. Failures never break the
 * page: they answer 204 with no body. Known limit (documented): a visitor can mint cookies and inflate their own exposures;
 * the SRM check and the minimum-exposure rules are the defence, not trust in the client.
 */
import { z } from "zod";
import type { ExperimentsRpc } from "./db";
import { loadRunningConfig, logExposure, logMetric, type RequestLike } from "./assign";
import { clientId, RateLimiter } from "@/lib/widgets/ratelimit";

const headers = { "Cache-Control": "no-store" };
const MAX_BODY = 1024;

const exposureBody = z.object({ experiment: z.string().regex(/^[a-z0-9][a-z0-9_-]{2,79}$/) }).strict();
const metricBody = z.object({ experiment: z.string().regex(/^[a-z0-9][a-z0-9_-]{2,79}$/), metric: z.string().regex(/^[a-z][a-z0-9_]{1,59}$/) }).strict();

export interface PublicDeps {
  rpc: ExperimentsRpc;
  /** The signed-in user id, or null. Called only for experiments whose unit is "user". */
  getUserId: () => Promise<string | null>;
  /** Per-client brake (PUB-06). Defaults to one limiter per server instance. */
  limiter?: RateLimiter;
  now?: () => number;
}

/** Each beacon costs a database read of the running experiments plus a write, and needs no credential, so one client may send only so many a minute. */
export const PUBLIC_EVENTS_PER_MINUTE = 120;
const sharedLimiter = new RateLimiter();

/** Cross-site POSTs are ignored: the browser's own fetch metadata or Origin must show same-site use. */
function sameSite(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite) return fetchSite === "same-origin" || fetchSite === "same-site" || fetchSite === "none";
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

export async function handlePublicEvent(request: Request, kind: "exposure" | "metric", deps: PublicDeps): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { ...headers, Allow: "POST" } });
  if (!sameSite(request)) return new Response(null, { status: 204, headers });
  const hit = (deps.limiter ?? sharedLimiter).hit(`xp:${kind}:${clientId(request.headers)}`, PUBLIC_EVENTS_PER_MINUTE, 60_000, deps.now?.() ?? Date.now());
  if (!hit.allowed) return new Response(null, { status: 429, headers: { ...headers, "Retry-After": String(Math.max(1, Math.ceil((hit.resetAt - (deps.now?.() ?? Date.now())) / 1000))) } });
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY) return Response.json({ ok: false, error: "too_large" }, { status: 413, headers });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400, headers });
  }
  const parsed = (kind === "exposure" ? exposureBody : metricBody).safeParse(raw);
  if (!parsed.success) return Response.json({ ok: false, error: "validation", issues: parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join("."), message: i.message })) }, { status: 400, headers });
  const b = parsed.data as { experiment: string; metric?: string };
  try {
    const config = await loadRunningConfig(deps.rpc);
    const exp = config.experiments.find((e) => e.key === b.experiment);
    if (!exp) return new Response(null, { status: 204, headers });
    const req: RequestLike = request;
    const userId = exp.unit === "user" ? await deps.getUserId() : null;
    if (kind === "exposure") {
      const r = await logExposure(deps.rpc, b.experiment, req, userId);
      return Response.json({ ok: true, logged: r.logged }, { status: 200, headers });
    }
    const r = await logMetric(deps.rpc, b.experiment, b.metric!, req, userId);
    return Response.json({ ok: true, recorded: r.recorded }, { status: 200, headers });
  } catch {
    // An undeclared metric (422 from SQL), a DB blip, anything else: the page must not care.
    return new Response(null, { status: 204, headers });
  }
}

