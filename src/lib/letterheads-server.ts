import { NG_LETTERHEADS } from "@/data/letterheads-ng";
import { GLOBAL_LETTERHEADS } from "@/data/letterheads-global";
import type { Letterhead } from "@/data/letterheads";
import { isInternationalStationeryAuthorized } from "@/lib/international-letterhead-authorization";
import { adminDb } from "@/lib/collector/db";

/** Audit URLs can point to confidential license grants. Never expose them to students. */
export function publicLetterhead(record: Letterhead): Letterhead {
  const {
    stationeryAuthorization: _permission,
    authorizationEvidenceUrl: _evidence,
    authorizationReviewedBy: _reviewer,
    authorizationReviewedAt: _date,
    ...studentFacing
  } = record;
  return studentFacing;
}

/** The full letterhead library on the server: team-added ones (Supabase) first, then the built-in set. Server only. */
async function custom(): Promise<Letterhead[]> {
  if (!process.env.SUPABASE_SECRET_KEY) return [];
  const { data } = await adminDb().from("letterheads_custom").select("record").order("updated_at", { ascending: false });
  return (data ?? []).map((r) => r.record as Letterhead).filter(isInternationalStationeryAuthorized);
}

export async function all(): Promise<Letterhead[]> {
  const extra = await custom();
  const ids = new Set(extra.map((l) => l.id));
  return [...extra, ...[...NG_LETTERHEADS, ...GLOBAL_LETTERHEADS].filter((l) => !ids.has(l.id))];
}
