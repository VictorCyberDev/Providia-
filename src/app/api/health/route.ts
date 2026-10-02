import { OPPORTUNITIES } from "@/data/opportunities";

/** Uptime check (polled by Supabase every 10 minutes; an alert email goes out if it fails). */
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true, listings: OPPORTUNITIES.length, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
