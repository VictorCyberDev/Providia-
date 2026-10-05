import { unsubscribe, validUnsubscribe } from "@/lib/reminders";
import { SUPABASE_ON } from "@/lib/supabase/server";

/**
 * Unsubscribe from reminder or digest emails. The link in each email carries a signed token, so no login is needed.
 * POST from the /unsubscribe page (form) or from the mail app's one-click button (RFC 8058).
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const url = new URL(request.url);
  let u = url.searchParams.get("u") ?? "";
  let k = url.searchParams.get("k") ?? "";
  let t = url.searchParams.get("t") ?? "";
  const form = await request.formData().catch(() => null);
  if (form?.get("u")) {
    u = String(form.get("u"));
    k = String(form.get("k") ?? "");
    t = String(form.get("t") ?? "");
  }
  const fromPage = !!form?.get("u");
  if (!SUPABASE_ON || !validUnsubscribe(u, k, t)) {
    return fromPage ? Response.redirect(new URL("/unsubscribe?error=1", url), 303) : new Response("Invalid link", { status: 400 });
  }
  const ok = await unsubscribe(u, k);
  if (fromPage) return Response.redirect(new URL(`/unsubscribe?done=${ok ? k : ""}${ok ? "" : "&error=1"}`, url), 303);
  return new Response(ok ? "Unsubscribed" : "Try again", { status: ok ? 200 : 500 });
}
