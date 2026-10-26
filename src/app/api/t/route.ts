import { adminDb } from "@/lib/collector/db";
import { SUPABASE_ON } from "@/lib/supabase/server";
import { handleCollect } from "@/lib/growth/collect";

/**
 * Privacy-light first-party analytics collector. The visitor id is sha256(daily salt + IP + browser),
 * so it cannot be linked across days or back to a person, and the IP itself is never stored. A
 * client-generated session id may also be supplied; it lives only for the browser session and lets
 * Admin measure a real session funnel without introducing a persistent cross-day identifier.
 * Bots are ignored. The request logic (limits, allow-lists, search-term gate) is src/lib/growth/collect.ts.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleCollect(request, {
    enabled: SUPABASE_ON,
    insert: async (row) => {
      await adminDb().from("analytics_events").insert(row);
    },
    recordSearchTerm: async ({ term, zero, visitor, country }) => {
      await adminDb().rpc("growth_record_search_term", { p_term: term, p_zero: zero, p_visitor: visitor, p_country: country });
    },
  });
}
