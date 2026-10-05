import { adminDb } from "@/lib/collector/db";
import { planFromRequest } from "@/lib/plan-server";
import { SUPABASE_ON } from "@/lib/supabase/server";

/** Admin API guard: the caller must be signed in with an email in ADMIN_EMAILS. Returns the service client or a Response. */
export async function adminOnly(request: Request) {
  if (!SUPABASE_ON) return { error: Response.json({ reason: "offline" }, { status: 503 }) };
  const who = await planFromRequest(request);
  if (!who.admin) return { error: Response.json({ reason: "forbidden" }, { status: who.signedIn ? 403 : 401 }) };
  return { db: adminDb(), userId: who.userId };
}

export const noStore = { "Cache-Control": "private, no-store" };
export const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
