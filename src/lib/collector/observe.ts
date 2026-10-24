import { createHash } from "node:crypto";
import { adminDb } from "./db";
import { fetchPage, htmlToText } from "./web";

/**
 * Real re-verification. A listing's "last verified" date moves only here, after Providia actually fetched its official
 * page and found the recorded deadline on it. A build, a deploy or a catalogue regeneration never moves it.
 *
 * Every check is stored as an immutable M3 source snapshot (public.m3_observe_source, migration 0037). This worker does
 * not write fact evidence, verify cycles, or change a listing's facts; a page that no longer shows the deadline is
 * flagged for review, not silently edited.
 */

export const EXTRACTOR_VERSION = "recheck-1";

const TRACKING = /^(utm_|fbclid|gclid|mc_|ref$|source$)/i;
export function normalizeSourceUrl(raw: string): string {
  const u = new URL(raw);
  u.hash = "";
  u.hostname = u.hostname.toLowerCase();
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, "");
  return u.toString();
}

/**
 * Source URLs originate from scraped pages, so they are untrusted. Only https URLs on a named public host are fetched:
 * no IP literals, localhost, single-label or internal-looking names, no credentials, no non-default ports.
 */
export function isSafePublicUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  const h = u.hostname.toLowerCase();
  if (!h.includes(".") || h.startsWith("[") || /^[\d.]+$/.test(h) || /(^|\.)(localhost|local|internal|intranet|lan|home|corp)$/.test(h)) return false;
  return true;
}

export const contentHash = (text: string) => createHash("sha256").update(text.replace(/\s+/g, " ").trim().toLowerCase()).digest("hex");

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Does the page text state this calendar date? Matches ISO, "15 October 2026", "October 15, 2026", "15th Oct 2026" and
 * numeric dd/mm/yyyy or mm/dd/yyyy (either reading counts, because a numeric date is genuinely ambiguous).
 * Deterministic and conservative: a date it cannot recognise is "not found", never "found".
 */
export function deadlineAppearsInText(text: string, isoDate: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const t = text.toLowerCase();
  if (t.includes(isoDate)) return true;
  const full = MONTHS[mo - 1]!;
  const names = [full, full.slice(0, 3), ...(full === "september" ? ["sept"] : [])].map(esc).join("|");
  const day = `0?${d}(?:st|nd|rd|th)?`;
  const dm = new RegExp(`(?<!\\d)${day}\\s+(?:of\\s+)?(?:${names})\\.?,?\\s+${y}(?!\\d)`);
  const md = new RegExp(`(?:${names})\\.?\\s+${day},?\\s+${y}(?!\\d)`);
  if (dm.test(t) || md.test(t)) return true;
  const numeric = new RegExp(`(?<!\\d)(?:0?${d}[/.-]0?${mo}|0?${mo}[/.-]0?${d})[/.-]${y}(?!\\d)`);
  return numeric.test(t);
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

export type Outcome = { slug: string; available: boolean; deadlineFound: boolean; changed: boolean; verifiedAdvanced: boolean };

export async function recheckBatch(max = 8, budgetMs = 120_000): Promise<{ checked: number; available: number; deadlineMissing: number; changed: number; failed: number; outcomes: Outcome[] }> {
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

  const out = { checked: 0, available: 0, deadlineMissing: 0, changed: 0, failed: 0, outcomes: [] as Outcome[] };
  for (const c of batch) {
    if (Date.now() - started > budgetMs) break;
    let normalized: string;
    try {
      if (!isSafePublicUrl(c.officialUrl)) throw new Error("unsafe source url");
      normalized = normalizeSourceUrl(c.officialUrl);
    } catch {
      out.failed++;
      continue;
    }
    const page = await fetchPage(c.officialUrl, { timeoutMs: 10_000 });
    const text = page?.html ? htmlToText(page.html, 20_000) : "";
    const available = !!page && page.status < 400 && text.length >= 300;
    const deadlineFound = available && deadlineAppearsInText(text, c.deadline);
    const { data: res, error } = await db.rpc("m3_observe_source", {
      p_cycle_id: c.cycleId,
      p_url: c.officialUrl,
      p_normalized_url: normalized,
      p_content_hash: contentHash(available ? text : `unavailable:${page?.status ?? "no-response"}`),
      p_http_status: page?.status ?? null,
      p_available: available,
      p_structured: { deadlineFound, textLength: text.length, finalUrl: page?.url ?? null },
      p_extractor_version: EXTRACTOR_VERSION,
    });
    out.checked++;
    if (error) {
      out.failed++;
      continue;
    }
    if (available) out.available++;
    const changed = !!(res as { changed?: boolean } | null)?.changed;
    if (changed) out.changed++;
    let verifiedAdvanced = false;
    if (available && deadlineFound) verifiedAdvanced = await advanceLastVerified(c.slug, today);
    else if (available) out.deadlineMissing++;
    out.outcomes.push({ slug: c.slug, available, deadlineFound, changed, verifiedAdvanced });
  }
  return out;
}

/** The only writer of a collected listing's lastVerified. Called after a real fetch that found the stored deadline. */
async function advanceLastVerified(slug: string, today: string): Promise<boolean> {
  const db = adminDb();
  const { data } = await db.from("collected_opportunities").select("record").eq("slug", slug).eq("status", "live").maybeSingle();
  const record = data?.record as Record<string, unknown> | undefined;
  if (!record || record.lastVerified === today) return false;
  const { error } = await db.from("collected_opportunities").update({ record: { ...record, lastVerified: today }, updated_at: new Date().toISOString() }).eq("slug", slug);
  return !error;
}
