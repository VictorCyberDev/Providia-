import { COUNTRY_NAMES } from "@/data/countries";
import type { LaunchKind, LocationReq } from "./types";
import { KIND_LABEL, known } from "./types";

/**
 * Career opportunity ingestion adapter (M16). Pure: parsing and mapping only, no network.
 *
 * Source of facts: schema.org JobPosting JSON-LD that an employer or programme publishes on its OWN page. That is the employer's own
 * machine-readable statement of the facts, so nothing is read out of free text and nothing is inferred. Every career fact in the
 * resulting record is KNOWN only when the posting states it in a field with an unambiguous meaning; otherwise it is UNKNOWN.
 *
 * What is never done: no scraping of job boards or aggregators (pages must be on a configured source's own hosts), no salary figures, no
 * remote/hybrid claim the posting does not make, no work-authorization or sponsorship inference (JobPosting has no field for it), no
 * skill extraction from prose, no copying of the description (the summary is a template over the structured facts). A posting without a
 * stated closing date is rejected, exactly like the existing collector, so every ingested record is on the same recheck path.
 */
export interface CareerSource {
  /** lower-case slug */
  id: string;
  /** The employer or programme, as it names itself. A posting whose hiringOrganization differs is rejected. */
  provider: string;
  /** Explicit https pages on the provider's own hosts. Nothing is discovered by following links. */
  pages: string[];
  /** An index or careers landing page on the same hosts, recorded as the second source. */
  listingUrl: string;
  /** Jobs are accepted only when the source is explicitly configured for them. */
  allowJobs: boolean;
  /** Who checked that fetching and storing these facts is permitted, when, and on what basis. Required. */
  permission: { checkedOn: string; basis: string };
}

export function validateCareerSource(s: CareerSource): string[] {
  const errors: string[] = [];
  const err = (m: string) => errors.push(`${s.id}: ${m}`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.id)) err("id must be lowercase-hyphen");
  if (s.provider.trim().length < 2) err("provider name required");
  const hosts = new Set<string>();
  for (const p of [...s.pages, s.listingUrl]) {
    try {
      const u = new URL(p);
      if (u.protocol !== "https:") err(`${p} is not https`);
      if (u.username || u.password) err(`${p} carries credentials`);
      hosts.add(u.hostname.replace(/^www\./, "").toLowerCase());
    } catch {
      err(`${p} is not a URL`);
    }
  }
  if (!s.pages.length) err("needs at least one page");
  if (hosts.size > 2) err("pages must stay on the provider's own hosts (at most two)");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.permission?.checkedOn ?? "")) err("permission.checkedOn must be a date");
  if ((s.permission?.basis ?? "").trim().length < 30) err("permission.basis must record why fetching this is permitted (terms, robots, official feed)");
  return errors;
}

/* ---------------- JSON-LD ---------------- */

export function extractJsonLd(html: string): unknown[] {
  const out: unknown[] = [];
  for (const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed: unknown = JSON.parse(m[1]!.trim());
      const walk = (n: unknown) => {
        if (Array.isArray(n)) n.forEach(walk);
        else if (n && typeof n === "object") {
          out.push(n);
          const g = (n as Record<string, unknown>)["@graph"];
          if (Array.isArray(g)) g.forEach(walk);
        }
      };
      walk(parsed);
    } catch {
      /* invalid JSON-LD is ignored, never repaired */
    }
  }
  return out;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

export function jobPostings(nodes: unknown[]): Obj[] {
  return nodes.filter(isObj).filter((n) => arr(n["@type"]).some((t) => t === "JobPosting"));
}

const NAME_TO_CODE: Map<string, string> = new Map(Object.entries(COUNTRY_NAMES).map(([code, name]) => [name.toLowerCase(), code]));
/** An ISO alpha-2 code or an exact country name, else null. No fuzzy matching. */
export function countryCodeOf(v: unknown): string | null {
  const s = str(isObj(v) ? (v.name ?? v.addressCountry) : v);
  if (!s) return null;
  if (/^[A-Za-z]{2}$/.test(s) && COUNTRY_NAMES[s.toUpperCase()]) return s.toUpperCase();
  return NAME_TO_CODE.get(s.toLowerCase()) ?? null;
}

const plain = (s: string, max: number) => s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/* ---------------- mapping ---------------- */

export type RejectReason =
  | "no-title"
  | "no-organisation"
  | "organisation-differs-from-source"
  | "no-closing-date"
  | "closing-date-unreadable"
  | "closed-or-closing-soon"
  | "kind-not-supported"
  | "bad-page-url";

export interface CollectedCareerRecord {
  status: "live";
  slug: string;
  title: string;
  shortTitle: string;
  summary: string;
  provider: string;
  hostCountry: string;
  levels: string[];
  fields: string[];
  deadline: string;
  officialUrl: string;
  sources: string[];
  requirements: [];
  domain: { kind: LaunchKind };
  career: CareerBlockOut;
  notes: string;
  collected: true;
  addedAt: string;
  updatedAt: string;
  lastVerified: string;
}

/** The raw `career` block as stored in a record: Known fields as {state, value}, omitted when unknown. */
export type CareerBlockOut = Record<string, unknown>;

export function careerKindOf(posting: Obj, allowJobs: boolean): LaunchKind | null {
  const title = str(posting.title)?.toLowerCase() ?? "";
  const types = arr(posting.employmentType).map((t) => String(t).toUpperCase());
  if (types.includes("INTERN") || /\bintern(ship)?s?\b/.test(title)) return /\bapprentice/.test(title) ? "apprenticeship" : "internship";
  if (/\bapprentice(ship)?s?\b/.test(title)) return "apprenticeship";
  if (/\btrainee(ship)?s?\b/.test(title)) return "traineeship";
  if (/\bgraduate\s+(programme|program|scheme|trainee)/.test(title)) return "graduate_programme";
  if (/\bfellowship\b/.test(title)) return "fellowship";
  return allowJobs ? "job" : null;
}

function locationOf(p: Obj): { loc: LocationReq | null; hostCountry: string } {
  const remote = str(p.jobLocationType)?.toUpperCase() === "TELECOMMUTE";
  const places = arr(p.jobLocation).filter(isObj);
  const codes = places.map((l) => (isObj(l.address) ? countryCodeOf(l.address.addressCountry) : null));
  const unresolved = places.length > 0 && codes.some((c) => c === null);
  const physical = [...new Set(codes.filter((c): c is string => c !== null))];
  const cityOf = (l: Obj) => (isObj(l.address) ? str(l.address.addressLocality) : null);
  if (remote) {
    const req = arr(p.applicantLocationRequirements).map(countryCodeOf);
    if (req.some((c) => c === null)) return { loc: null, hostCountry: "XX" };
    return { loc: { mode: "remote", countries: [...new Set(req as string[])] }, hostCountry: "XX" };
  }
  if (!places.length || unresolved || !physical.length) return { loc: null, hostCountry: "XX" };
  const place = places.length === 1 ? cityOf(places[0]!) : null;
  return { loc: { mode: "in_person", countries: physical, ...(place ? { place: place.slice(0, 120) } : {}) }, hostCountry: physical.length === 1 ? physical[0]! : "XX" };
}

const DEGREE: Record<string, "secondary" | "undergraduate" | "postgraduate" | "none"> = { "high school": "secondary", "bachelor degree": "undergraduate", "postgraduate degree": "postgraduate", "no requirements": "none" };

function degreeOf(p: Obj): { minLevel: "none" | "secondary" | "undergraduate" | "postgraduate"; status: "completed" } | null {
  for (const e of arr(p.educationRequirements)) {
    const cat = str(isObj(e) ? e.credentialCategory : e)?.toLowerCase();
    if (cat && DEGREE[cat]) return { minLevel: DEGREE[cat]!, status: "completed" };
  }
  return null;
}

function experienceOf(p: Obj): { minMonths: number } | null {
  for (const e of arr(p.experienceRequirements)) {
    if (isObj(e) && typeof e.monthsOfExperience === "number" && Number.isInteger(e.monthsOfExperience) && e.monthsOfExperience >= 0 && e.monthsOfExperience <= 600) return { minMonths: e.monthsOfExperience };
  }
  return null;
}

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").replace(/[\s_]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
function hash6(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36).padStart(6, "0").slice(0, 6);
}
const day = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/** Drops tracking parameters and fragments so the page key is stable. */
export function cleanPageUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_|ref$|source$)/i.test(k)) u.searchParams.delete(k);
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

export interface MapContext {
  source: CareerSource;
  /** The page the posting was read from (final URL after redirects). */
  pageUrl: string;
  today: string;
}

export function recordFromPosting(p: Obj, ctx: MapContext): { ok: true; record: CollectedCareerRecord } | { ok: false; reason: RejectReason } {
  const { source, today } = ctx;
  const title = str(p.title);
  if (!title) return { ok: false, reason: "no-title" };
  const org = str(isObj(p.hiringOrganization) ? p.hiringOrganization.name : p.hiringOrganization);
  if (!org) return { ok: false, reason: "no-organisation" };
  // A page hosted by the source but about another organisation is not this provider's opportunity.
  if (org.toLowerCase() !== source.provider.toLowerCase()) return { ok: false, reason: "organisation-differs-from-source" };
  const pageUrl = cleanPageUrl(ctx.pageUrl);
  if (!pageUrl) return { ok: false, reason: "bad-page-url" };

  const vt = str(p.validThrough);
  if (!vt) return { ok: false, reason: "no-closing-date" };
  const deadline = vt.match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
  if (!deadline || Number.isNaN(Date.parse(`${deadline}T00:00:00Z`))) return { ok: false, reason: "closing-date-unreadable" };
  if (day(deadline) < day(today) + 2) return { ok: false, reason: "closed-or-closing-soon" };

  const kind = careerKindOf(p, source.allowJobs);
  if (!kind) return { ok: false, reason: "kind-not-supported" };

  const { loc, hostCountry } = locationOf(p);
  const deg = degreeOf(p);
  const exp = experienceOf(p);
  const types = arr(p.employmentType).map((t) => String(t).toUpperCase());
  const paid = isObj(p.baseSalary) ? true : types.includes("VOLUNTEER") ? false : null;
  const skillsText = arr(p.skills).map((s) => str(s)).filter((s): s is string => s !== null).join("; ");

  const career: CareerBlockOut = {};
  if (loc) career.location = known(loc);
  if (deg) career.degree = known(deg);
  if (exp) career.experience = known(exp);
  if (paid !== null) career.compensation = known({ paid });
  if (skillsText) career.statedSkillsText = plain(skillsText, 1000);
  // Left out on purpose, so they stay UNKNOWN: skills (no free-text extraction), workAuthorization, languages.

  const place = loc?.place ?? (loc && loc.countries.length === 1 ? COUNTRY_NAMES[loc.countries[0]!] : null);
  const shortOrg = org.slice(0, 40);
  const record: CollectedCareerRecord = {
    status: "live",
    slug: `${slugify(org).slice(0, 24)}-${slugify(title).slice(0, 40)}-${deadline.slice(0, 4)}-${hash6(pageUrl)}`.replace(/-+/g, "-"),
    title: title.slice(0, 140),
    shortTitle: title.slice(0, 60),
    // A template over structured facts. The employer's description is not copied.
    summary: `${KIND_LABEL[kind]} at ${shortOrg}${loc?.mode === "remote" ? ", remote" : place ? ` in ${place}` : ""}. Requirements and how to apply are on the official page.`.slice(0, 200),
    provider: org,
    hostCountry,
    levels: deg && deg.minLevel !== "none" ? [deg.minLevel === "secondary" ? "secondary" : deg.minLevel === "undergraduate" ? "undergraduate" : "postgraduate"] : [],
    fields: [],
    deadline,
    officialUrl: pageUrl,
    sources: [pageUrl, source.listingUrl],
    requirements: [],
    domain: { kind },
    career,
    notes: `Read from the employer's own page (schema.org JobPosting) by the career adapter (${source.id}). Only facts the page states are recorded; everything else is unknown.`,
    collected: true,
    addedAt: today,
    updatedAt: today,
    lastVerified: today,
  };
  return { ok: true, record };
}
