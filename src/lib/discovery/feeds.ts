import type { DiscoveryEntity, EntityIndex } from "./entities";
import type { EntityType, LiveSwitch } from "./flags";

/**
 * Public feeds. Each feed is a pure selection over the canonical entity index, rendered as JSON Feed 1.1 and as Atom 1.0.
 * Dates are the entities' recorded `updatedAt`; no publication date is invented. Atom requires a date on every entry, so an
 * entity with no recorded date is left out of the Atom file (it stays in the JSON file, undated). Only entities whose page
 * asks to be indexed are selected, so a feed never advertises a page that is noindex.
 */
export interface FeedDef {
  slug: string;
  title: string;
  description: string;
  /** Types that must be live for this feed to exist. */
  requires: EntityType[];
  atom: boolean;
}

export const FEEDS: FeedDef[] = [
  { slug: "new-opportunities", title: "Newly verified opportunities", description: "Opportunities whose official page Providia checked and confirmed in the last 14 days.", requires: ["programme"], atom: true },
  { slug: "changed-opportunities", title: "Changed opportunities", description: "Re-checks in the last 60 days that found a field different on the official page.", requires: ["change"], atom: true },
  { slug: "closing-soon", title: "Opportunities closing soon", description: "Open opportunities with a recorded deadline in the next 14 days, earliest first.", requires: ["programme"], atom: true },
  { slug: "careers", title: "Careers", description: "Career roles in Providia's authored career framework.", requires: ["career"], atom: true },
  { slug: "skills", title: "Skills", description: "Skills in Providia's authored career framework.", requires: ["skill"], atom: true },
  { slug: "courses", title: "Course metadata", description: "Public metadata for Providia courses, newest review first.", requires: ["course"], atom: true },
  { slug: "learning-paths", title: "Learning paths", description: "Ordered sequences of Providia courses mapped to roles.", requires: ["path"], atom: true },
  { slug: "newsroom", title: "Newsroom", description: "Newly checked opportunities, recorded changes and closing deadlines, each linked to its official source.", requires: ["newsroom"], atom: true },
];

export interface FeedItem {
  id: string;
  url: string;
  title: string;
  summary: string;
  updatedAt: string | null;
  type: EntityType;
  extra?: Record<string, unknown>;
}

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const day = (v: string | null) => (v ? v.slice(0, 10) : "");
const item = (e: DiscoveryEntity, extra?: Record<string, unknown>): FeedItem => ({ id: e.id, url: e.canonicalUrl, title: e.title, summary: e.summary, updatedAt: e.updatedAt, type: e.type, ...(extra ? { extra } : {}) });
const byUpdatedDesc = (a: DiscoveryEntity, b: DiscoveryEntity) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") || a.id.localeCompare(b.id);
const MAX_ITEMS = 100;

const listed = (index: EntityIndex, type: EntityType) => index.byType(type).filter((e) => e.hasOwnPage && e.indexable);

function currentCycle(index: EntityIndex, programme: DiscoveryEntity) {
  const id = programme.relationships.find((r) => r.rel === "currentCycle")?.target.id;
  return id ? index.byId.get(id) : undefined;
}

export function feedDef(slug: string): FeedDef | undefined {
  return FEEDS.find((f) => f.slug === slug);
}

/** A feed exists when every type it needs is live. A live type with no entities yields an empty feed, not a 404. */
export const feedAvailable = (def: FeedDef, isLive: LiveSwitch): boolean => def.requires.every((type) => isLive({ type }));

export function selectFeedItems(slug: string, index: EntityIndex): FeedItem[] {
  const today = index.today;
  switch (slug) {
    case "new-opportunities": {
      const since = addDays(today, -14);
      return index.byType("programme")
        .map((p) => ({ p, c: currentCycle(index, p) }))
        .filter(({ p, c }) => c?.attributes.trust === "verified" && day(p.updatedAt) >= since && day(p.updatedAt) <= today)
        .sort((a, b) => byUpdatedDesc(a.p, b.p))
        .slice(0, MAX_ITEMS)
        .map(({ p, c }) => item(p, { deadline: c!.attributes.deadline, status: c!.attributes.status }));
    }
    case "closing-soon": {
      const until = addDays(today, 14);
      return index.byType("programme")
        .map((p) => ({ p, c: currentCycle(index, p) }))
        .filter(({ c }) => c && c.attributes.status === "open" && String(c.attributes.deadline) >= today && String(c.attributes.deadline) <= until)
        .sort((a, b) => String(a.c!.attributes.deadline).localeCompare(String(b.c!.attributes.deadline)) || a.p.id.localeCompare(b.p.id))
        .slice(0, MAX_ITEMS)
        .map(({ p, c }) => item(p, { deadline: c!.attributes.deadline }));
    }
    case "changed-opportunities": {
      const since = addDays(today, -60);
      return index.byType("change").filter((c) => day(c.updatedAt) >= since).sort(byUpdatedDesc).slice(0, MAX_ITEMS).map((c) => item(c, { field: c.attributes.field }));
    }
    case "careers": return listed(index, "career").sort(byUpdatedDesc).slice(0, MAX_ITEMS).map((e) => item(e));
    case "skills": return listed(index, "skill").sort(byUpdatedDesc).slice(0, MAX_ITEMS).map((e) => item(e));
    case "courses": return listed(index, "course").sort(byUpdatedDesc).slice(0, MAX_ITEMS).map((e) => item(e, { level: e.attributes.level, estimatedHours: e.attributes.estimatedHours, lessonCount: e.attributes.lessonCount }));
    case "learning-paths": return listed(index, "path").sort(byUpdatedDesc).slice(0, MAX_ITEMS).map((e) => item(e, { stepCount: e.attributes.stepCount }));
    case "newsroom": return listed(index, "newsroom").sort(byUpdatedDesc).slice(0, MAX_ITEMS).map((e) => item(e, { franchise: e.attributes.franchise }));
    default: return [];
  }
}

export function renderJsonFeed(def: FeedDef, items: FeedItem[], siteUrl: string) {
  return {
    version: "https://jsonfeed.org/version/1.1",
    title: `Providia: ${def.title}`,
    description: def.description,
    home_page_url: siteUrl,
    authors: [{ name: "Providia", url: siteUrl }],
    feed_url: `${siteUrl}/feeds/${def.slug}.json`,
    language: "en",
    items: items.map((i) => ({
      id: i.id,
      url: i.url,
      title: i.title,
      summary: i.summary,
      ...(i.updatedAt ? { date_modified: /^\d{4}-\d{2}-\d{2}$/.test(i.updatedAt) ? `${i.updatedAt}T00:00:00Z` : i.updatedAt } : {}),
      _providia: { type: i.type, ...(i.extra ?? {}) },
    })),
  };
}

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const atomDate = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00Z` : v);

/** Atom needs an `updated` on every entry; only feeds whose items are always dated use it. An empty feed is stamped with the evaluation date. */
export function renderAtomFeed(def: FeedDef, items: FeedItem[], siteUrl: string, today: string): string {
  const dated = items.filter((i) => i.updatedAt);
  const updated = atomDate(dated.map((i) => i.updatedAt!).sort().pop() ?? today);
  const entries = dated.map((i) => `<entry><id>${esc(i.id.includes(":") ? `${siteUrl}/#${i.id}` : i.id)}</id><title>${esc(i.title)}</title><link rel="alternate" href="${esc(i.url)}"/><updated>${esc(atomDate(i.updatedAt!))}</updated><summary>${esc(i.summary)}</summary></entry>`);
  return `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><id>${esc(`${siteUrl}/feeds/${def.slug}.atom`)}</id><title>${esc(`Providia: ${def.title}`)}</title><subtitle>${esc(def.description)}</subtitle><link rel="self" href="${esc(`${siteUrl}/feeds/${def.slug}.atom`)}"/><link rel="alternate" href="${esc(siteUrl)}"/><author><name>Providia</name><uri>${esc(siteUrl)}</uri></author><updated>${esc(updated)}</updated>${entries.join("")}</feed>`;
}
