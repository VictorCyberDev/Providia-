import { isCrossSiteMutation } from "@/lib/security/origin";
import { SUPABASE_ON, userFromRequest } from "@/lib/supabase/server";
import { MasteryError } from "./service";

export const noStore = { "Cache-Control": "private, no-store" };
export const json = (status: number, body: unknown) => Response.json(body, { status, headers: noStore });

/** Signed-in learner or a Response to return. The user id comes from the verified session, never from the request body. */
export async function learnerOnly(request: Request): Promise<{ userId: string } | { error: Response }> {
  // Cookie-authenticated writes from another site are refused before anything else is read (bearer-token and server calls carry no Origin).
  if (isCrossSiteMutation(request)) return { error: json(403, { reason: "cross-site" }) };
  if (!SUPABASE_ON) return { error: json(503, { reason: "offline" }) };
  const who = await userFromRequest(request);
  if (!who) return { error: json(401, { reason: "signed-out" }) };
  return { userId: who.user.id };
}

export async function readJson(request: Request, maxBytes = 120_000): Promise<unknown | Response> {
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

const STATUS: Record<MasteryError["code"], number> = { bad_input: 400, too_large: 413, blocked: 409, not_found: 404, forbidden: 403, conflict: 409, rate_limited: 429 };

/** Map a thrown MasteryError to a response; anything else is a 500 with no internal detail. */
export function fail(e: unknown): Response {
  if (e instanceof MasteryError) return json(STATUS[e.code], { reason: e.code, message: e.message });
  return json(500, { reason: "error" });
}

export const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const isSlug = (s: unknown): s is string => typeof s === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length <= 80;
