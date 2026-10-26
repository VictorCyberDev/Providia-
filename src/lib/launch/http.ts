import { SUPABASE_ON, userFromRequest } from "@/lib/supabase/server";
import { LaunchError } from "./interview-service";

export const noStore = { "Cache-Control": "private, no-store" };
export const json = (status: number, body: unknown) => Response.json(body, { status, headers: noStore });

/** Signed-in learner or a Response to return. The user id comes from the verified session, never from the request body. */
export async function learnerOnly(request: Request): Promise<{ userId: string } | { error: Response }> {
  if (!SUPABASE_ON) return { error: json(503, { reason: "offline" }) };
  const who = await userFromRequest(request);
  if (!who) return { error: json(401, { reason: "signed-out" }) };
  return { userId: who.user.id };
}

export async function readJson(request: Request, maxBytes = 40_000): Promise<unknown | Response> {
  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > maxBytes) return json(413, { reason: "too-large" });
  try {
    const text = await request.text();
    if (text.length > maxBytes) return json(413, { reason: "too-large" });
    return JSON.parse(text);
  } catch {
    return json(400, { reason: "bad-request" });
  }
}

const STATUS: Record<LaunchError["code"], number> = { bad_input: 400, not_found: 404, blocked: 409, conflict: 409, rate_limited: 429 };

/** Map a thrown LaunchError to a response; anything else is a 500 with no internal detail. */
export function fail(e: unknown): Response {
  if (e instanceof LaunchError) return json(STATUS[e.code], { reason: e.code, message: e.message });
  return json(500, { reason: "error" });
}

/** Browsers always send Origin on cross-site posts. Cookie-authenticated writes from another site are refused (bearer-token calls are unaffected). */
export function crossSite(request: Request): Response | null {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
      if (new URL(origin).host !== host) return json(403, { reason: "cross-site" });
    } catch {
      return json(403, { reason: "cross-site" });
    }
  }
  return request.headers.get("sec-fetch-site") === "cross-site" ? json(403, { reason: "cross-site" }) : null;
}

export const isObject =(v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
