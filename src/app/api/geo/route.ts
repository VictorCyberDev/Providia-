import { NextResponse } from "next/server";

/**
 * Legacy compatibility endpoint. Providia no longer turns network location into a person fact.
 * Locale formatting may use browser locale client-side, but country/residence/education remain explicit.
 */
export function GET() {
  return NextResponse.json({ country: null, source: "disabled" }, { headers: { "Cache-Control": "no-store" } });
}
