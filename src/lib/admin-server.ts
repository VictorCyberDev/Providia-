import type { SupabaseClient, User } from "@supabase/supabase-js";
import { adminDb } from "@/lib/collector/db";
import { isConfirmedAdmin } from "@/lib/security/admin-identity";
import { isCrossSiteMutation } from "@/lib/security/origin";
import { SUPABASE_ON, userFromRequest } from "@/lib/supabase/server";

export interface AdminGateDeps {
  accountsOn: boolean;
  user(request: Request): Promise<{ user: User } | null>;
  db(): SupabaseClient;
  isAdmin?(user: User): boolean;
}

/**
 * Admin API guard. Order matters and is tested: a cross-site mutation is refused before anything else (an admin's cookie must not be
 * usable by another site), then the caller must be signed in, then their email must be in ADMIN_EMAILS AND confirmed by the identity
 * provider. Returns the service client or a Response.
 */
export async function adminGate(request: Request, deps: AdminGateDeps) {
  if (isCrossSiteMutation(request)) return { error: Response.json({ reason: "cross-site" }, { status: 403 }) };
  if (!deps.accountsOn) return { error: Response.json({ reason: "offline" }, { status: 503 }) };
  const who = await deps.user(request);
  if (!who) return { error: Response.json({ reason: "forbidden" }, { status: 401 }) };
  if (!(deps.isAdmin ?? ((u: User) => isConfirmedAdmin(u)))(who.user)) return { error: Response.json({ reason: "forbidden" }, { status: 403 }) };
  return { db: deps.db(), userId: who.user.id as string | null };
}

/** Admin API guard: the caller must be signed in with a confirmed email in ADMIN_EMAILS. Returns the service client or a Response. */
export const adminOnly = (request: Request) => adminGate(request, { accountsOn: SUPABASE_ON, user: userFromRequest, db: adminDb });

export const noStore = { "Cache-Control": "private, no-store" };
export const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
