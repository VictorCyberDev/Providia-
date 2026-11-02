import type { ZodType } from "zod";
import { SITE_URL } from "@/lib/config";
import { SUPABASE_ON, userFromRequest } from "@/lib/supabase/server";
import { isConfirmedAdmin } from "@/lib/security/admin-identity";
import { businessCode, statusForCode } from "./rpc";

/** Shared plumbing for the M23/M24 API routes: no-store JSON, session users, admin check, same-origin guard, bounded JSON bodies. */
export const NO_STORE = { "Cache-Control": "private, no-store" } as const;
export const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => Response.json(body, { status, headers: { ...NO_STORE, ...extra } });

export const backendReady = (): boolean => SUPABASE_ON && Boolean(process.env.SUPABASE_SECRET_KEY);
export const offline = () => json({ ok: false, error: "offline" }, 503);

export interface SessionUser {
  id: string;
  email: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
}

/**
 * Same-origin guard for state-changing requests. A bearer token is not ambient (a browser does not attach it on its own), so it is enough.
 * A cookie session is ambient, so the request must say it comes from our own origin (Origin, or Sec-Fetch-Site: same-origin).
 */
export function sameOriginOk(request: Request, siteUrl: string = SITE_URL): boolean {
  if (/^Bearer\s+\S+/i.test(request.headers.get("authorization") ?? "")) return true;
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).origin === new URL(siteUrl).origin || new URL(origin).origin === new URL(request.url).origin;
    } catch {
      return false;
    }
  }
  return request.headers.get("sec-fetch-site") === "same-origin";
}

export async function sessionUser(request: Request): Promise<SessionUser | null> {
  const who = await userFromRequest(request);
  if (!who) return null;
  return {
    id: who.user.id,
    email: who.user.email ?? null,
    email_confirmed_at: who.user.email_confirmed_at ?? null,
    confirmed_at: who.user.confirmed_at ?? null,
  };
}

/** The signed-in user, or a ready 401/503 Response. Mutating methods also pass the same-origin guard. */
export async function requireUser(request: Request): Promise<{ user: SessionUser } | { error: Response }> {
  if (!backendReady()) return { error: offline() };
  if (request.method !== "GET" && request.method !== "HEAD" && !sameOriginOk(request)) return { error: json({ ok: false, error: "forbidden_origin" }, 403) };
  const user = await sessionUser(request);
  return user ? { user } : { error: json({ ok: false, error: "signed_out" }, 401) };
}

/** An admin (confirmed email in ADMIN_EMAILS), or a ready Response. The email is the audit actor. */
export async function requireAdmin(request: Request): Promise<{ admin: SessionUser & { email: string } } | { error: Response }> {
  const r = await requireUser(request);
  if ("error" in r) return r;
  if (!r.user.email || !isConfirmedAdmin(r.user)) return { error: json({ ok: false, error: "forbidden" }, 403) };
  return { admin: { ...r.user, email: r.user.email } };
}

/** Read and validate a JSON body of at most `maxBytes`. Validation errors carry paths only, never submitted values. */
export async function readBody<T>(request: Request, schema: ZodType<T>, maxBytes = 16_384): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return { ok: false, response: json({ ok: false, error: "too_large" }, 413) };
  const text = await request.text();
  if (text.length > maxBytes) return { ok: false, response: json({ ok: false, error: "too_large" }, 413) };
  let raw: unknown;
  try {
    raw = text ? JSON.parse(text) : {};
  } catch {
    return { ok: false, response: json({ ok: false, error: "bad_json" }, 400) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, response: json({ ok: false, error: "invalid", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 422) };
  return { ok: true, data: parsed.data };
}

/** Map a thrown SQL business error to a stable machine code; anything else is a generic 500 that leaks nothing. */
export function failure(e: unknown): Response {
  const code = businessCode(e);
  if (code) return json({ ok: false, error: code }, statusForCode(code));
  console.error("partners route failed", e instanceof Error ? e.message.slice(0, 200) : "unknown");
  return json({ ok: false, error: "internal_error" }, 500);
}
