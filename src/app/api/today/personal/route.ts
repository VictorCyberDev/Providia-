import { adminDb } from "@/lib/collector/db";
import { RateLimiter, clientId } from "@/lib/widgets/ratelimit";
import { userFromRequest } from "@/lib/supabase/server";
import { sanitizeContext } from "@/domain/today/personal";
import { contextFromState } from "@/lib/today/context";
import { personalEdition } from "@/lib/today/personal";
import type { State } from "@/lib/store";

/**
 * The personalised Today read model. Privacy contract:
 *   GET   signed in: reads ONLY the caller's own user_state row (by the id from their session, never from the request), projects it
 *         onto the context allowlist and compiles.
 *   POST  local-only (no account): the body is projected onto the same allowlist (anything else is dropped) and compiled.
 * Nothing is stored or logged, responses are `no-store`, and the output contains public listing data plus the reason it is shown.
 */
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store, private" };
const MAX_BODY = 16_000;

async function learning(uid: string): Promise<{ enrolled: string[]; completed: string[] }> {
  try {
    const { learnDeps } = await import("@/lib/learn/runtime");
    const store = learnDeps().store;
    const [enrollments, certificates] = await Promise.all([store.enrollments(uid), store.certificates(uid)]);
    return { enrolled: enrollments.map((e) => e.slug), completed: certificates.filter((c) => c.status === "valid").map((c) => c.slug) };
  } catch {
    return { enrolled: [], completed: [] };
  }
}

export async function GET(request: Request) {
  const who = await userFromRequest(request);
  if (!who) return Response.json({ error: "sign_in_required" }, { status: 401, headers: noStore });
  let state: Partial<State> | null = null;
  try {
    const { data } = await adminDb().from("user_state").select("state").eq("user_id", who.user.id).maybeSingle();
    state = (data?.state as Partial<State> | undefined) ?? null;
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
  }
  return Response.json({ edition: personalEdition(contextFromState(state, await learning(who.user.id))) }, { headers: noStore });
}

const postLimiter = new RateLimiter();

export async function POST(request: Request) {
  // Anonymous and unauthenticated by design: a best-effort per-instance brake (a Vercel firewall rule is the hard limit).
  if (!postLimiter.hit(`today:${clientId(request.headers)}`, 20).allowed) return Response.json({ error: "rate_limited" }, { status: 429, headers: { ...noStore, "Retry-After": "60" } });
  const text = await request.text();
  if (text.length > MAX_BODY) return Response.json({ error: "too_large" }, { status: 413, headers: noStore });
  let body: unknown;
  try {
    body = JSON.parse(text || "{}");
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400, headers: noStore });
  }
  return Response.json({ edition: personalEdition(sanitizeContext(body)) }, { headers: noStore });
}

export const runtime = "nodejs";
