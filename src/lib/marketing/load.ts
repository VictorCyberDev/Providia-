import type { SupabaseClient } from "@supabase/supabase-js";
import { compileMarketing, type EventRow, type Marketing, type ProfileRow } from "@/domain/marketing/compile";

/** Reads the raw rows for a window and compiles them. Server only. Pages of 1,000, at most 100 pages; beyond that the window is reported as capped. */
export const PAGE = 1000;
export const MAX_PAGES = 100;

export async function loadMarketing(sb: SupabaseClient, days: number, now = new Date()): Promise<Marketing> {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const events: EventRow[] = [];
  let truncated = false;
  for (let p = 0; p < MAX_PAGES; p++) {
    const { data, error } = await sb.from("analytics_events")
      .select("at, kind, visitor, path, name, referrer, utm_source, utm_medium, utm_campaign, country, device, signed_in, plus")
      .gte("at", since).order("id", { ascending: false }).range(p * PAGE, p * PAGE + PAGE - 1);
    if (error) throw new Error(`analytics read failed: ${error.message}`);
    events.push(...((data ?? []) as EventRow[]));
    if ((data?.length ?? 0) < PAGE) break;
    if (p === MAX_PAGES - 1) truncated = true;
  }
  const { data: profiles, error: pe } = await sb.from("profiles").select("country, plan, paid_until, plus_until, created_at").limit(50_000);
  if (pe) throw new Error(`profiles read failed: ${pe.message}`);
  return compileMarketing(events, (profiles ?? []) as ProfileRow[], { days, now, truncated });
}
