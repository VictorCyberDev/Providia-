import { adminDb } from "./db";
import { contentHash, deadlineAppearsInText } from "../../domain/sources/deadline";
import { normalizeSourceUrl } from "../../domain/sources/url";
import { RECHECK_EXTRACTOR_VERSION, recheckSource, type RecheckOutcome } from "../sources/recheck";
import { validatePublicUrl } from "../sources/safe-fetch";
import { legacyVerifiedDateUpdate } from "../sources/managed-scholarship-freshness.mjs";

/**
 * Real re-verification. A listing's "last verified" date moves only here, after Providia actually fetched its official
 * page through the hardened fetcher (src/lib/sources/safe-fetch.ts) and found the recorded deadline on it. A build, a
 * deploy or a catalogue regeneration never moves it.
 *
 * Every check is stored as an immutable M3 source snapshot through public.source_record_recheck (migration 0042), which
 * wraps public.m3_observe_source (0037) and adds observed facts, change events, fact-level review flags, health and
 * last-known-good. This worker does not write fact evidence, verify cycles, or change a listing's facts; a page that no
 * longer shows the deadline, or that now says applications are closed, is flagged for review, not silently edited.
 */

export const EXTRACTOR_VERSION = RECHECK_EXTRACTOR_VERSION;

// Re-exported: these helpers moved to src/domain/sources and remain part of this module's public surface.
export { contentHash, deadlineAppearsInText, normalizeSourceUrl };

/**
 * Source URLs originate from scraped pages, so they are untrusted. Only https URLs on a named public host are fetched:
 * no IP literals, localhost, single-label or internal-looking names, no credentials, no non-default ports.
 * (DNS is validated again at fetch time, for every address and every redirect hop.)
 */
export function isSafePublicUrl(raw: string): boolean {
  return validatePublicUrl(raw).ok;
}

export type RecheckCandidate = { slug: string; cycleId: string; deadline: string; officialUrl: string; lastCheckedAt: string | null };

/** Order for rechecks: nearest deadline first (within 30 days), then never-checked, then oldest check. Pure. */
export function recheckOrder(items: RecheckCandidate[], today: string): RecheckCandidate[] {
  const day = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
  const rank = (c: RecheckCandidate) => {
    const days = day(c.deadline) - day(today);
    const urgent = days >= 0 && days <= 30;
    return [urgent ? 0 : 1, urgent ? days : 0, c.lastCheckedAt ? Date.parse(c.lastCheckedAt) : -1] as const;
  };
  return [...items].sort((a, b) => {
    const [ua, da, ca] = rank(a);
    const [ub, db, cb] = rank(b);
    return ua - ub || da - db || ca - cb;
  });
}

export type Outcome = { slug: string; available: boolean; deadlineFound: boolean; changed: boolean; verifiedAdvanced: boolean; healthState: string | null; materialChanges: number; skipped: string | null };

export async function recheckBatch(max = 8, budgetMs = 120_000): Promise<{ checked: number; available: number; deadlineMissing: number; changed: number; failed: number; skipped: number; materialChanges: number; unavailable: number; expired: number; outcomes: Outcome[] }> {
  const started = Date.now();
  const db = adminDb();
  const today = new Date().toISOString().slice(0, 10);
  const { data: cycles } = await db.from("opportunity_cycles").select("id, legacy_slug, deadline, official_url").eq("status", "live").gte("deadline", today).not("official_url", "is", null).limit(500);
  const ids = (cycles ?? []).map((c) => c.id as string);
  const checked = new Map<string, string>();
  if (ids.length) {
    const { data: srcs } = await db.from("opportunity_sources").select("cycle_id, last_checked_at").in("cycle_id", ids);
    for (const s of srcs ?? []) {
      const prev = checked.get(s.cycle_id as string);
      if (s.last_checked_at && (!prev || s.last_checked_at > prev)) checked.set(s.cycle_id as string, s.last_checked_at as string);
    }
  }
  const candidates: RecheckCandidate[] = (cycles ?? []).map((c) => ({ slug: c.legacy_slug as string, cycleId: c.id as string, deadline: c.deadline as string, officialUrl: c.official_url as string, lastCheckedAt: checked.get(c.id as string) ?? null }));
  const batch = recheckOrder(candidates, today).slice(0, max);

  const out = { checked: 0, available: 0, deadlineMissing: 0, changed: 0, failed: 0, skipped: 0, materialChanges: 0, unavailable: 0, expired: 0, outcomes: [] as Outcome[] };
  for (const c of batch) {
    if (Date.now() - started > budgetMs) break;
    let r: RecheckOutcome;
    try {
      r = await recheckSource(db, { cycleId: c.cycleId, slug: c.slug, url: c.officialUrl, deadline: c.deadline });
    } catch {
      out.checked++;
      out.failed++;
      continue;
    }
    if (r.skipped) {
      // Not authoritative, unreadable content or an unsafe URL: nothing was recorded and no health changed.
      out.skipped++;
      out.outcomes.push({ slug: c.slug, available: false, deadlineFound: false, changed: false, verifiedAdvanced: false, healthState: null, materialChanges: 0, skipped: r.skipped });
      continue;
    }
    out.checked++;
    if (r.available) out.available++;
    if (r.healthState === "unavailable") out.unavailable++;
    if (r.changed) out.changed++;
    out.materialChanges += r.materialChanges;
    let verifiedAdvanced = false;
    // lastVerified moves only when the page was read, still states the recorded deadline, and does not say applications are closed.
    if (r.available && r.deadlineFound && !r.closedSeen && r.materialChanges === 0) verifiedAdvanced = await advanceLastVerified(c.slug, today);
    else if (r.available && !r.deadlineFound) out.deadlineMissing++;
    out.outcomes.push({ slug: c.slug, available: r.available, deadlineFound: r.deadlineFound, changed: r.changed, verifiedAdvanced, healthState: r.healthState, materialChanges: r.materialChanges, skipped: null });
  }
  // Sources of cycles that are no longer live become 'expired' (their last-known-good evidence is kept).
  try {
    const { data } = await db.rpc("source_mark_expired", { p_limit: 200 });
    if (typeof data === "number") out.expired = data;
  } catch {
    /* best effort: the next run retries */
  }
  return out;
}

/** Legacy listings can update lastVerified. Managed facts remain sealed; their source rechecks are projected read-only. */
async function advanceLastVerified(slug: string, today: string): Promise<boolean> {
  const db = adminDb();
  const { data } = await db.from("collected_opportunities").select("record").eq("slug", slug).eq("status", "live").maybeSingle();
  const record = data?.record as Record<string, unknown> | undefined;
  const nextRecord = legacyVerifiedDateUpdate(record, today);
  if (!nextRecord) return false;
  const { error } = await db.from("collected_opportunities").update({ record: nextRecord, updated_at: new Date().toISOString() }).eq("slug", slug);
  return !error;
}
