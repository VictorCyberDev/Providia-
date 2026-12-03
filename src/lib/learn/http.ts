import { safeNextPath } from "@/lib/safe-next";
import { userFromRequest } from "@/lib/supabase/server";
import { learnBackendReady } from "./auth";

/** Small helpers shared by the Learn route handlers: body parsing, same-origin check, auth, form-or-JSON responses. Server only. */
const MAX_BODY = 32_000;

export interface Body {
  isForm: boolean;
  data: Record<string, unknown>;
}

/** JSON or form-encoded body, size capped. Anything unparsable is an empty object. */
export async function readBody(request: Request): Promise<Body> {
  const type = request.headers.get("content-type") ?? "";
  const isForm = type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data");
  try {
    if (isForm) {
      const text = await request.clone().text();
      if (text.length > MAX_BODY) return { isForm, data: {} };
      const fd = await request.formData();
      const data: Record<string, unknown> = {};
      for (const [k, v] of fd.entries()) if (typeof v === "string" && !(k in data)) data[k] = v;
      return { isForm, data };
    }
    const text = await request.text();
    if (text.length > MAX_BODY) return { isForm, data: {} };
    const parsed: unknown = JSON.parse(text);
    return { isForm, data: typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {} };
  } catch {
    return { isForm, data: {} };
  }
}

/** Browsers always send Origin on cross-site form posts. Reject a mismatch (cookies are SameSite=Lax too; this is belt and braces). */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
      if (new URL(origin).host !== host) return false;
    } catch {
      return false;
    }
  }
  return request.headers.get("sec-fetch-site") !== "cross-site";
}

export async function learnerFrom(request: Request): Promise<{ id: string; email: string | null; name: string | null } | "signed-out" | "unavailable"> {
  if (!learnBackendReady()) return "unavailable";
  const who = await userFromRequest(request);
  if (!who) return "signed-out";
  const meta = (who.user.user_metadata ?? {}) as { full_name?: unknown };
  return { id: who.user.id, email: who.user.email ?? null, name: typeof meta.full_name === "string" ? meta.full_name : null };
}

export const asString = (v: unknown): string => (typeof v === "string" ? v : "");
export const asBool = (v: unknown): boolean => v === true || v === "true" || v === "on" || v === "1";

/** 303 to a validated root-relative path, so the browser keeps its public origin and auth cookie behind a reverse proxy. */
export function see(_request: Request, path: string): Response {
  return new Response(null, { status: 303, headers: { Location: safeNextPath(path, "/learn"), "Cache-Control": "no-store" } });
}

export const noStore = { "Cache-Control": "private, no-store" } as const;
export const json = (body: unknown, status = 200): Response => Response.json(body, { status, headers: noStore });

export function gate(who: Awaited<ReturnType<typeof learnerFrom>>): Response | null {
  if (who === "unavailable") return json({ error: "unavailable", message: "Progress tracking is not available in this build because accounts are not configured." }, 503);
  if (who === "signed-out") return json({ error: "signed-out", message: "Sign in to track your progress." }, 401);
  return null;
}
