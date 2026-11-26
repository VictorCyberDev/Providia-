import { signupAccessFor } from "@/lib/auth/signup-access";
import { userFromRequest } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Only returns a yes/no completion decision. No personal profile, PII, or
 * private exemption/Terms timestamps are exposed to the browser.
 */
export async function GET(request: Request) {
  const who = await userFromRequest(request, { allowIncomplete: true });
  if (!who) return Response.json({ reason: "signed-out" }, { status: 401 });
  const state = await signupAccessFor(who.user.id);
  if (state === "unavailable") return Response.json({ reason: "unavailable" }, { status: 503 });
  return Response.json({ requiresCompletion: state === "incomplete" }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
