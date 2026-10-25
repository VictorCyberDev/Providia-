/**
 * Pure catalogue helpers for /learn: query parsing, filtering and server-side pagination over thin course summaries.
 * No node or framework imports, so it is unit-testable and safe to bundle anywhere. The page renders ONE page of cards,
 * never the whole catalogue.
 */
export const PAGE_SIZE = 12;
export const SCHOOLS = [
  { id: "ai", label: "AI" },
  { id: "sw", label: "Software" },
  { id: "lead", label: "Leadership" },
  { id: "career", label: "Career" },
] as const;
export const LEVELS = [
  { id: "beginner", label: "Beginner" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
] as const;

export type SchoolId = (typeof SCHOOLS)[number]["id"];
export type LevelId = (typeof LEVELS)[number]["id"];

export interface CatalogueQuery {
  q: string;
  school: SchoolId | "";
  cluster: string;
  level: LevelId | "";
  page: number;
}

export interface CardCourse {
  slug: string;
  title: string;
  summary: string;
  school: string;
  cluster: string;
  level: string;
  estimatedHours: number;
  lessonCount: number;
  moduleCount: number;
}

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

/** Untrusted query-string values in, a safe query out. Unknown filter values are dropped, not echoed. */
export function parseCatalogueQuery(raw: Raw): CatalogueQuery {
  const school = first(raw.school);
  const level = first(raw.level);
  const page = Number.parseInt(first(raw.page), 10);
  return {
    q: first(raw.q).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80),
    school: SCHOOLS.some((s) => s.id === school) ? (school as SchoolId) : "",
    cluster: first(raw.cluster).trim().slice(0, 80),
    level: LEVELS.some((l) => l.id === level) ? (level as LevelId) : "",
    page: Number.isFinite(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

export function filterCourses<T extends CardCourse>(all: T[], query: Pick<CatalogueQuery, "q" | "school" | "cluster" | "level">): T[] {
  const terms = norm(query.q).split(/\s+/).filter(Boolean);
  return all.filter((c) => {
    if (query.school && c.school !== query.school) return false;
    if (query.level && c.level !== query.level) return false;
    if (query.cluster && c.cluster !== query.cluster) return false;
    if (!terms.length) return true;
    const hay = norm(`${c.title} ${c.summary} ${c.cluster} ${c.slug.replace(/-/g, " ")}`);
    return terms.every((t) => hay.includes(t));
  });
}

export interface Page<T> {
  items: T[];
  page: number;
  pages: number;
  total: number;
  from: number;
  to: number;
}

/** One page of results. A page past the end clamps to the last page, so a stale link never shows an empty list for a non-empty result. */
export function paginate<T>(all: T[], page: number, size = PAGE_SIZE): Page<T> {
  const total = all.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const p = Math.min(Math.max(1, page), pages);
  const start = (p - 1) * size;
  const items = all.slice(start, start + size);
  return { items, page: p, pages, total, from: total === 0 ? 0 : start + 1, to: start + items.length };
}

/** Stable order for the catalogue: school, then cluster, then level (beginner first), then title. */
export function sortCourses<T extends CardCourse>(all: T[]): T[] {
  const levelRank = (l: string) => LEVELS.findIndex((x) => x.id === l);
  const schoolRank = (s: string) => SCHOOLS.findIndex((x) => x.id === s);
  return [...all].sort((a, b) => schoolRank(a.school) - schoolRank(b.school) || a.cluster.localeCompare(b.cluster) || levelRank(a.level) - levelRank(b.level) || a.title.localeCompare(b.title));
}

/** Query string for links that keep the current filters. Empty values are omitted. */
export function catalogueHref(query: Partial<CatalogueQuery>, overrides: Partial<CatalogueQuery> = {}): string {
  const m = { ...query, ...overrides };
  const p = new URLSearchParams();
  if (m.q) p.set("q", m.q);
  if (m.school) p.set("school", m.school);
  if (m.cluster) p.set("cluster", m.cluster);
  if (m.level) p.set("level", m.level);
  if (m.page && m.page > 1) p.set("page", String(m.page));
  const s = p.toString();
  return s ? `/learn?${s}` : "/learn";
}

export const schoolLabel = (id: string): string => SCHOOLS.find((s) => s.id === id)?.label ?? id;
export const levelLabelOf = (id: string): string => LEVELS.find((l) => l.id === id)?.label ?? id;
