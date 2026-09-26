import { NextResponse, type NextRequest } from "next/server";

/**
 * Invite links: /join/<code>. Remembers who invited you for 30 days (pv_ref, strictly necessary so the
 * friend who invited you gets credit), then sends you to sign-up.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const clean = code.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16);
  const res = NextResponse.redirect(new URL(clean ? `/signup?ref=${clean}` : "/signup", request.url));
  if (clean) res.cookies.set("pv_ref", clean, { maxAge: 60 * 60 * 24 * 30, path: "/", sameSite: "lax", secure: true });
  return res;
}
