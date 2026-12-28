import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ON, userFromCookies } from "@/lib/supabase/server";
import { isConfirmedAdmin } from "@/lib/security/admin-identity";

/**
 * Edge proxy (Next 16 "middleware").
 * - Country auto-detect: copies the 2-letter code from Vercel's
 *   x-vercel-ip-country header into a first-party cookie. The IP address is
 *   never read, stored or logged. Locally the header is absent and the UI
 *   falls back to a manual country selector.
 * - noindex on private areas (the app, admin, sign-up flow and invite links).
 * - /admin only for the accounts in ADMIN_EMAILS (checked against the Supabase session on the server).
 * - The Vercel alias and www host redirect to the preferred non-www domain, so Google sees one site.
 */
export async function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").toLowerCase().split(":")[0];
  if (host === "providia.vercel.app" || host === "www.providia.app") {
    const to = new URL(request.nextUrl.pathname + request.nextUrl.search, "https://providia.app");
    return NextResponse.redirect(to, 308);
  }
  const res = NextResponse.next();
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
