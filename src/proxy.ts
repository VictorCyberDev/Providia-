import { NextResponse, type NextRequest } from "next/server";

/**
 * Edge proxy (Next 16 "middleware").
 * - Country auto-detect: copies the 2-letter code from Vercel's
 *   x-vercel-ip-country header into a first-party cookie. The IP address is
 *   never read, stored or logged. Locally the header is absent and the UI
 *   falls back to a manual country selector.
 * - noindex on private areas (the app, admin, sign-up flow and invite links).
 */
export function proxy(request: NextRequest) {
  const res = NextResponse.next();
  const country = request.headers.get("x-vercel-ip-country");
  if (country && /^[A-Z]{2}$/.test(country) && request.cookies.get("pv_country")?.value !== country) {
    res.cookies.set("pv_country", country, { path: "/", sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 });
  }
  if (/^\/(app|admin|api|auth|join|onboarding|verify|signup|login)(\/|$)/.test(request.nextUrl.pathname)) res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icons/|sw.js|manifest.webmanifest|robots.txt|icon.svg).*)"],
};
