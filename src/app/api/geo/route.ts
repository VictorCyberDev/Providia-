import { NextResponse, type NextRequest } from "next/server";

/** Returns only the 2-letter country from the edge header. Never the IP. Not cached, not logged. */
export function GET(request: NextRequest) {
  const c = request.headers.get("x-vercel-ip-country");
  return NextResponse.json({ country: c && /^[A-Z]{2}$/.test(c) ? c : null }, { headers: { "Cache-Control": "no-store" } });
}
