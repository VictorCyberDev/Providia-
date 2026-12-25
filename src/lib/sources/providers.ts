import type { DiscoveryEntity, EntityIndex } from "@/lib/discovery/entities";
import { formatDay, isoDay } from "./public-provenance";

/**
 * Public provider pages (M12). Pure view models over the canonical entity index (src/lib/discovery) and the source network's
 * public summary. A provider page states who the organiser is as named on official pages, which of its programmes Providia lists
 * and what state they are in, which domains an editor confirmed as theirs, and how reachable its official pages are.
 * It never states or implies a partnership, endorsement, accreditation or rating.
 *
 * Thin-page rule: organiser URLs remain resolvable for correction, but only profiles with at least two distinct verified programmes enter public directories and search.
 */

export const PROVIDERS_PER_PAGE = 24;

export interface ProviderListItem {
  slug: string;
  name: string;
  path: string;
  programmeCount: number;
  openCount: number;
  /** Latest recorded check of any of its listings, ISO date, or null. */
  lastChecked: string | null;
}

export interface ProviderProgramme {
  slug: string;
  title: string;
  path: string;
  kind: string;
  status: "open" | "upcoming" | "closed";
  statusText: string;
  deadline: string | null;
  cycleCount: number;
  lastChecked: string | null;
}

export interface ProviderTrust {
  /** True when the source network has a record for this provider. False means every field below is unknown, not zero. */
  known: boolean;
  /** Domains an editor confirmed belong to this provider. Unconfirmed and rejected domains are never listed. */
  domains: string[];
  sources: SourceSummary | null;
  /** Listings a correction can name. Empty when the network does not know the provider. */
  cycles: Array<{ id: string; title: string }>;
  /** Whether the on-page correction form can store a claim. */
  correctionForm: boolean;
}

export interface SourceSummary {
  total: number;
  reachable: number;
  unreachable: number;
  other: number;
  neverChecked: number;
  lastChecked: string | null;
}

export const NO_TRUST: ProviderTrust = { known: false, domains: [], sources: null, cycles: [], correctionForm: false };

const providerEntities = (index: EntityIndex) => index.byType("provider");

export function listProviders(index: EntityIndex): ProviderListItem[] {
  return providerEntities(index)
    .filter((e) => e.indexable)
    .map((e) => {
      const programmes = providerProgrammes(e, index);
      return { slug: e.key, name: e.title, path: e.canonicalPath, programmeCount: programmes.length, openCount: programmes.filter((p) => p.status === "open").length, lastChecked: isoDay(e.updatedAt) };
    })
    .filter((p) => p.programmeCount >= 2)
    .sort((a, b) => a.name.localeCompare(b.name, "en") || a.slug.localeCompare(b.slug));
}

export function paginateProviders<T>(items: T[], page: number, size = PROVIDERS_PER_PAGE) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const p = Number.isInteger(page) && page >= 1 ? Math.min(page, pages) : 1;
  const from = (p - 1) * size;
  return { page: p, pages, total: items.length, from: items.length ? from + 1 : 0, to: Math.min(items.length, from + size), items: items.slice(from, from + size) };
}

export const parsePageParam = (v: string | string[] | undefined): number => {
  const s = Array.isArray(v) ? v[0] : v;
  return s && /^[1-9]\d{0,3}$/.test(s) ? Number(s) : 1;
};

export function providerProgrammes(provider: DiscoveryEntity, index: EntityIndex): ProviderProgramme[] {
  const out: ProviderProgramme[] = [];
  for (const r of provider.relationships) {
    if (r.rel !== "programme") continue;
    const e = index.byId.get(r.target.id);
    if (!e || e.type !== "programme") continue;
    const cur = (e.attributes.currentCycle ?? {}) as { status?: string; opens?: string | null; deadline?: string | null };
    const status = cur.status === "open" || cur.status === "upcoming" || cur.status === "closed" ? cur.status : "closed";
    const deadline = isoDay(cur.deadline ?? null);
    const opens = isoDay(cur.opens ?? null);
    out.push({
      slug: e.key,
      title: e.title,
      path: e.canonicalPath,
      kind: String(e.attributes.kind ?? "other"),
      status,
      statusText: status === "open" ? (deadline ? `Open. Deadline ${formatDay(deadline)}` : "Open") : status === "upcoming" ? (opens ? `Opens ${formatDay(opens)}` : "Not open yet") : deadline ? `Closed ${formatDay(deadline)}` : "Closed",
      deadline,
      cycleCount: Number(e.attributes.cycleCount ?? 1),
      lastChecked: isoDay(e.updatedAt),
    });
  }
  const rank = { open: 0, upcoming: 1, closed: 2 } as const;
  return out.sort((a, b) => rank[a.status] - rank[b.status] || (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || a.title.localeCompare(b.title, "en"));
}

/** The page model, including noindex review pages with zero verified programmes; null only for an unknown organiser slug. */
export function providerFor(index: EntityIndex, slug: string): { entity: DiscoveryEntity; programmes: ProviderProgramme[] } | null {
  const entity = index.byId.get(`provider:${slug}`);
  if (!entity || entity.type !== "provider") return null;
  const programmes = providerProgrammes(entity, index);
  return { entity, programmes };
}

// ----------------------------------------------------------------------------------------------------------------------
// Source health summary (public wording)

export interface SourceRowIn { id: number; status: string; last_checked_at: string | null }
export interface HealthRowIn { source_id: number; health_state: string }

export function summariseSources(sources: SourceRowIn[], health: HealthRowIn[]): SourceSummary | null {
  if (!sources.length) return null;
  const state = new Map(health.map((h) => [h.source_id, h.health_state]));
  let reachable = 0, unreachable = 0, other = 0, neverChecked = 0;
  for (const s of sources) {
    const h = state.get(s.id) ?? (s.status === "active" ? "healthy" : s.status === "unavailable" ? "unavailable" : "other");
    if (!s.last_checked_at) neverChecked++;
    if (h === "healthy" || h === "restored") reachable++;
    else if (h === "unavailable" || h === "degraded") unreachable++;
    else other++;
  }
  const lastChecked = sources.map((s) => isoDay(s.last_checked_at)).filter((x): x is string => !!x).sort().pop() ?? null;
  return { total: sources.length, reachable, unreachable, other, neverChecked, lastChecked };
}

/** One plain sentence. Unknown stays unknown. */
export function sourceHealthSentence(s: SourceSummary | null): string {
  if (!s) return "We do not have source checks recorded for this organiser yet.";
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const parts = [`We track ${plural(s.total, "official page")} for this organiser's listings.`];
  parts.push(`${s.reachable} of ${s.total} loaded at the latest check.`);
  if (s.unreachable) parts.push(`${plural(s.unreachable, "page")} could not be reached recently.`);
  if (s.other) parts.push(`${plural(s.other, "page")} moved, redirect or no longer need checking.`);
  if (s.neverChecked) parts.push(`${plural(s.neverChecked, "page")} ${s.neverChecked === 1 ? "has" : "have"} not been checked yet.`);
  return parts.join(" ");
}
