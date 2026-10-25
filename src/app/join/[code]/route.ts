import { NextResponse, type NextRequest } from "next/server";
import { REF_COOKIE, REF_COOKIE_MAX_AGE, normaliseCode } from "@/domain/partners/attribution";
import { backendReady } from "@/lib/partners/http";
import { partnersRpc } from "@/lib/partners/rpc";
import { registerVisit } from "@/lib/referral/service";

/**
 * Invite links: /join/<code>. The code is a tracked link code (10 characters, carries moment, channel and campaign in the database) or a
 * member's own legacy code. A real code is counted in an ANONYMOUS daily counter (no visitor id, no IP, no user agent) and remembered for
 * 30 days in the strictly necessary pv_ref cookie, so the friend who invited you gets credit; then you are sent to sign-up carrying the same
 * code. An unknown code is dropped (nothing is remembered) when the accounts backend can tell. No third-party tracker, no fingerprint.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let clean = normaliseCode(code);
  if (clean && backendReady()) {
    try {
      const v = await registerVisit(await partnersRpc(), clean);
      if (!v.valid) clean = "";
    } catch {
      // the counter is best effort: a database hiccup must not break an invite
    }
  }
  const res = NextResponse.redirect(new URL(clean ? `/signup?ref=${clean}` : "/signup", request.url));
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  if (clean) res.cookies.set(REF_COOKIE, clean, { maxAge: REF_COOKIE_MAX_AGE, path: "/", sameSite: "lax", secure: true });
  return res;
}
