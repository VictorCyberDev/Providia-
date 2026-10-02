import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import type { NextRequest, NextResponse } from "next/server";

/**
 * Server-side Supabase helpers (route handlers and the proxy). The browser client keeps the session in
 * cookies, so the server can tell who is signed in without trusting anything the page says.
 */
export const SUPABASE_ON = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

/** Accounts allowed into /admin (comma-separated emails in ADMIN_EMAILS). Empty = nobody. */
export function isAdminEmail(email: string | null | undefined): boolean {
  const list = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return !!email && list.includes(email.toLowerCase());
}

/** The signed-in user from the request cookies (refreshing the session onto `res` when needed). */
export async function userFromCookies(req: NextRequest, res?: NextResponse): Promise<User | null> {
  if (!SUPABASE_ON) return null;
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => list.forEach(({ name, value, options }) => res?.cookies.set(name, value, options)),
    },
  });
  const { data } = await sb.auth.getUser();
  return data.user ?? null;
}

/** The user behind an `Authorization: Bearer <access token>` header, or from cookies as a fallback. */
export async function userFromRequest(req: Request): Promise<{ user: User; token: string | null } | null> {
  if (!SUPABASE_ON) return null;
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || null;
  if (token) {
    const { data } = await createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } }).auth.getUser(token);
    return data.user ? { user: data.user, token } : null;
  }
  const user = await userFromCookies(req as unknown as NextRequest);
  return user ? { user, token: null } : null;
}

/** Supabase acting as the signed-in user (RLS applies). */
export function userClient(token: string): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
