import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ON, userFromCookies } from "@/lib/supabase/server";
import { isConfirmedAdmin } from "@/lib/security/admin-identity";

/**
 * Edge proxy (Next 16 "middleware").
 * - Never converts IP/geolocation headers into nationality, residence or study context.
 * - noindex on private areas (the app, admin, sign-up flow and invite links).
 * - /admin only for confirmed admin accounts.
 * - providia.vercel.app redirects to the canonical domain.
 */
export async function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  if (host === "providia.vercel.app") {
    const to = new URL(request.nextUrl.pathname + request.nextUrl.search, "https://providia.app");
    return NextResponse.redirect(to, 308);
  }

  const res = NextResponse.next();
  if (SUPABASE_ON && /^\/admin(\/|$)/.test(request.nextUrl.pathname)) {
    const user = await userFromCookies(request, res);
    if (!user) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(request.nextUrl.pathname)}`, request.url));
    if (!isConfirmedAdmin(user)) return NextResponse.rewrite(new URL("/forbidden", request.url), { status: 403 });
  }

  // Deliberately clear the legacy inferred-country cookie. Explicit profile context is stored separately.
  if (request.cookies.has("pv_country")) res.cookies.delete("pv_country");

  if (/^\/(app|admin|api|auth|join|onboarding|verify|signup|login|r|unsubscribe)(\/|$)/.test(request.nextUrl.pathname)) {
    res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icons/|sw.js|manifest.webmanifest|robots.txt|icon.svg|embed/).*)"],
};
