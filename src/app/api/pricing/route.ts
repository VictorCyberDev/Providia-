import { userFromRequest } from "@/lib/supabase/server";
import { quoteFor } from "@/lib/pricing/server";

/** The localized Plus price for this visitor, resolved on the server. Public (no account needed); an account only improves market detection. */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const who = await userFromRequest(request).catch(() => null);
  const q = await quoteFor(who?.user.id);
  if (!q) return Response.json({ available: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return Response.json({ available: true, ...q }, { headers: { "Cache-Control": "private, no-store" } });
}
