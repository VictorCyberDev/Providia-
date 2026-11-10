import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ON, userFromCookies } from "@/lib/supabase/server";
import { isConfirmedAdmin } from "@/lib/security/admin-identity";
import { corsHeaders } from "@/lib/partners/cors";

/**
 * Edge proxy (Next 16 "middleware").
 * - Country auto-detect: copies the 2-letter code from Vercel's
 *   x-vercel-ip-country header into a first-party cookie. The IP address is
 *   never read, stored or logged. Locally the header is absent and the UI
 *   falls back to a manual country selector.
 * - noindex on private areas (the app, admin, sign-up flow and invite links).
 * - /admin only for the accounts in ADMIN_EMAILS (checked against the Supabase session on the server).
 * - providia.vercel.app redirects to the real domain, so Google sees one site.
 */
export async function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  if (host === "providia.vercel.app") {
    const to = new URL(request.nextUrl.pathname + request.nextUrl.search, "https://providia.app");
    return NextResponse.redirect(to, 308);
  }
  // Standalone Ambassador site: Bearer-token CORS for the ambassador API paths only (see lib/partners/cors.ts).
  const cors = corsHeaders(request.nextUrl.pathname, request.headers.get("origin"));
  if (cors && request.method === "OPTIONS") return new NextResponse(null, { status: 204, headers: cors });
  const res = NextResponse.next();
  if (cors) for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  if (SUPABASE_ON && /^\/admin(\/|$)/.test(request.nextUrl.pathname)) {
    const user = await userFromCookies(request, res);
    if (!user) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(request.nextUrl.pathname)}`, request.url));
    if (!isConfirmedAdmin(user)) return NextResponse.rewrite(new URL("/forbidden", request.url), { status: 403 });
  }
  const country = request.headers.get("x-vercel-ip-country");
  if (country && /^[A-Z]{2}$/.test(country) && request.cookies.get("pv_country")?.value !== country) {
    res.cookies.set("pv_country", country, { path: "/", sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 });
  }
  if (/^\/(app|admin|api|auth|join|onboarding|verify|signup|login|r|unsubscribe)(\/|$)/.test(request.nextUrl.pathname)) res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icons/|sw.js|manifest.webmanifest|robots.txt|icon.svg|embed/).*)"],
};
