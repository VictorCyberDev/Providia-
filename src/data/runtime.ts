/* eslint-disable @typescript-eslint/no-explicit-any -- Legacy dynamic catalogue shape; tracked for typed schema migration. */
import "server-only";
import { OPPORTUNITIES } from "./opportunities";
import type { Field, Funding, Level, Opportunity, OpportunityType, Requirement, Verification } from "./types";

const LEVELS = new Set<Level>(["secondary", "undergraduate", "postgraduate"]);
const FIELDS = new Set<Field>(["engineering", "medicine", "law", "business", "science", "computing", "arts", "any"]);
const FUNDING = new Set<Funding>(["full", "partial", "stipend", "travel"]);
const DOCS = new Set(["waec", "jamb", "cgpa-slip", "transcript", "student-id", "passport", "english-test", "cv", "recommendation", "statement", "proof-of-funds", "admission-letter", "research-proposal", "state-of-origin"]);
const TYPES = new Set<OpportunityType>(["scholarship", "fellowship", "internship", "competition", "research", "graduate_program", "grant", "apprenticeship", "traineeship", "accelerator", "job", "other"]);
const AFRICA = "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW".split(" ");
const EUROPE = "AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA".split(" ");
const AMERICAS = "AR BS BB BZ BO BR CA CL CO CR CU DM DO EC SV GD GT GY HT HN JM MX NI PA PY PE KN LC VC SR TT US UY VE".split(" ");
const OCEANIA = "AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU".split(" ");
const LEVEL_LABEL: Record<Level, string> = { secondary: "Secondary school", undergraduate: "Undergraduate", postgraduate: "Postgraduate" };

const today = () => new Date().toISOString().slice(0, 10);
const day = (iso: string) => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / 86_400_000);
const age = (iso?: string) => (iso ? day(today()) - day(iso) : Infinity);
const continentOf = (country: string): Opportunity["continent"] =>
  AFRICA.includes(country) ? "africa" : EUROPE.includes(country) ? "europe" : AMERICAS.includes(country) ? "americas" : OCEANIA.includes(country) ? "oceania" : country && country !== "XX" ? "asia" : "unknown";
const place = (country: string) => {
  if (!country || country === "XX") return "Online";
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(country) ?? country; } catch { return country; }
};
const offKey = (url?: string) => {
  try {
    const parsed = new URL(url ?? "");
    return `${parsed.hostname.replace(/^www\./, "").toLowerCase()}${parsed.pathname.replace(/\/+$/, "").toLowerCase()}`;
  } catch {
    return String(url ?? "").toLowerCase();
  }
};

function typeOf(record: Record<string, unknown>): { type: OpportunityType; typeSource: "official" | "title" } {
  if (typeof record.type === "string" && TYPES.has(record.type as OpportunityType)) return { type: record.type as OpportunityType, typeSource: "official" };
  const title = `${record.title ?? ""} ${record.shortTitle ?? ""}`.toLowerCase();
  const pick = (type: OpportunityType) => ({ type, typeSource: "title" as const });
  if (/\bfellow(ship)?s?\b/.test(title)) return pick("fellowship");
  if (/\bintern(ship)?s?\b/.test(title)) return pick("internship");
  if (/\b(prize|competition|challenge|contest|hackathon|olympiad|awards? for)\b/.test(title)) return pick("competition");
  if (/\b(scholarships?|scholars program(me)?|bursar(y|ies)|studentships?|tuition waiver|financial aid|full-cost aid)\b/.test(title)) return pick("scholarship");
  if (/\b(grants?|funding|fund)\b/.test(title)) return pick("grant");
  if (/\b(doctoral|phd|master'?s|graduate) (programme|program|school|training|degree|in)\b/.test(title)) return pick("graduate_program");
  if (/\bresearch\b/.test(title)) return pick("research");
  return pick("other");
}

function verificationOf(record: Record<string, any>, lastVerified: string): Verification {
  const evidence = "Read from the official page by Providia’s collector";
  const confirmed = (condition: boolean, why: string) => condition
    ? { status: "confirmed" as const, checkedAt: lastVerified, source: String(record.officialUrl ?? ""), method: "collector" as const, evidence }
    : { status: "unconfirmed" as const, checkedAt: lastVerified, source: String(record.officialUrl ?? ""), method: "collector" as const, evidence: why };
  const amountText = String(record.amountText ?? "");
  const base: Verification = {
    officialSource: confirmed(/^https:\/\//.test(String(record.officialUrl ?? "")) && Array.isArray(record.sources) && record.sources.length >= 2, "No official page recorded"),
    applicationPortal: { status: "unchecked" },
    deadline: confirmed(Boolean(record.deadline) && !record.deadlineUnconfirmed, "The deadline isn’t confirmed on the official page"),
    funding: confirmed(Boolean(amountText) && !/not stated|not specified|no cash stated|check the official/i.test(amountText), "The official page doesn’t state the amount"),
    eligibility: confirmed(Boolean(record.eligibleCountries) && (record.levels ?? []).length > 0, "Eligibility isn’t fully stated on the official page"),
    provider: confirmed(Boolean(record.provider), "The provider isn’t named on the official page"),
  };
  const later = record.verification && typeof record.verification === "object" ? record.verification : {};
  for (const key of Object.keys(base) as Array<keyof Verification>) if (later[key]?.status) base[key] = later[key];
  return base;
}

function normalize(record: Record<string, any>): Opportunity | null {
  const now = today();
  if (record.status === "expired" || record.status === "rejected") return null;
  const slug = typeof record.slug === "string" ? record.slug : "";
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) return null;
  const officialUrl = typeof record.officialUrl === "string" ? record.officialUrl : "";
  if (!/^https:\/\//.test(officialUrl)) return null;
  const sources = Array.isArray(record.sources) ? record.sources.filter((value: unknown): value is string => typeof value === "string" && /^https?:\/\//.test(value)) : [];
  if (sources.length < 2) return null;
  const deadline = typeof record.deadline === "string" ? record.deadline : "";
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return null;
  if (deadline && deadline < now) return null;
  if (!deadline && !record.deadlineUnconfirmed) return null;

  const levels = (Array.isArray(record.levels) ? record.levels : []).filter((value: unknown): value is Level => typeof value === "string" && LEVELS.has(value as Level));
  const fields = (Array.isArray(record.fields) ? record.fields : []).filter((value: unknown): value is Field => typeof value === "string" && FIELDS.has(value as Field));
  if (!levels.length && !record.career) return null;
  const funding: Funding = FUNDING.has(record.funding as Funding) ? record.funding as Funding : "partial";
  const requirements: Requirement[] = (Array.isArray(record.requirements) ? record.requirements : [])
    .filter((item: any) => item && DOCS.has(item.doc))
    .map((item: any) => ({ doc: item.doc, label: String(item.label ?? item.doc), status: item.status === "confirmed" ? "confirmed" : "verify", ...(item.min && typeof item.min === "object" ? { min: item.min } : {}) }));
  const lastVerified = String(record.lastVerified || record.addedAt || now);
  const addedAt = String(record.addedAt || now);
  const badges: Opportunity["badges"] = age(addedAt) <= 7 ? ["new"] : record.updatedAt && record.updatedAt !== addedAt && age(String(record.updatedAt)) <= 7 ? ["updated"] : [];
  const host = String(record.hostCountry || "XX").toUpperCase();
  const article = record.article && typeof record.article === "object" ? record.article : null;
  const words = article ? [article.dek, article.whatYouGet, article.tips, ...(article.whoFor ?? []), ...(article.howToApply ?? [])].join(" ").split(/\s+/).length : 0;
  const inferred = typeOf(record);

  return {
    id: slug,
    slug,
    title: String(record.title ?? slug),
    shortTitle: String(record.shortTitle || record.title || slug),
    summary: String(record.summary ?? ""),
    provider: String(record.provider ?? ""),
    trust: record.verification && typeof record.verification === "object" && record.verification.officialSource?.status !== "confirmed" ? "unverified" : age(lastVerified) <= 21 ? "verified" : "unverified",
    country: host,
    continent: continentOf(host),
    levels,
    fields: fields.length ? fields : ["any"],
    funding,
    amountText: String(record.amountText ?? ""),
    ...(record.opens ? { opens: String(record.opens) } : {}),
    deadline,
    ...(record.deadlineNote ? { deadlineNote: String(record.deadlineNote) } : {}),
    badges,
    ...(record.minCgpa?.value && record.minCgpa?.scale ? { minCgpa: record.minCgpa } : {}),
    eligibility: { countries: record.eligibleCountries === "any" ? "any" : Array.isArray(record.eligibleCountries) ? record.eligibleCountries : record.career ? [] : "any", ...(record.eligibilityNote ? { note: String(record.eligibilityNote) } : {}) },
    requirements,
    ...(record.statementPrompt?.prompt ? { statementPrompt: { prompt: String(record.statementPrompt.prompt), ...(Number(record.statementPrompt.words) > 0 ? { words: Number(record.statementPrompt.words) } : {}) } } : {}),
    officialUrl,
    lastVerified,
    ...inferred,
    verification: verificationOf(record, lastVerified),
    ...(record.career && typeof record.career === "object" ? { career: record.career } : {}),
    ...(record.domain && typeof record.domain === "object" ? { domain: record.domain } : {}),
    scamSignals: [],
    sources,
    ...(article?.dek ? { article: {
      headline: String(record.title ?? slug),
      dek: String(article.dek),
      kicker: `${place(host)} · ${levels.map((level) => LEVEL_LABEL[level]).join(" · ")}`,
      editor: "Providia collector",
      editorRole: "Checked automatically against the official page",
      authorship: "automated",
      reviewedOn: lastVerified,
      readMinutes: Math.max(2, Math.round(words / 200)),
      whoFor: Array.isArray(article.whoFor) ? article.whoFor.map(String) : [],
      whatYouGet: String(article.whatYouGet ?? record.amountText ?? ""),
      howToApply: Array.isArray(article.howToApply) ? article.howToApply.map(String) : [],
      tips: String(article.tips ?? ""),
      insight: { commonMistake: String(article.commonMistake ?? ""), typicalTimeline: String(article.typicalTimeline ?? "") },
    } } : {}),
  };
}

type CollectedRow = { record: Record<string, any> };

// A small process-local last-known-good snapshot protects warm Render instances from
// transient PostgREST timeouts. Next's revalidation cache provides a second layer;
// neither cache changes the source verification timestamp used by normalize().
const CATALOGUE_LIMIT = 500;
const CATALOGUE_TIMEOUT_MS = 8_000;
const LAST_GOOD_MAX_AGE_MS = 5 * 60_000;
let lastGoodRows: CollectedRow[] | null = null;
let lastGoodAt = 0;

function normalizeRows(rows: CollectedRow[]): Opportunity[] {
  return rows
    .map((row) => normalize(row.record))
    .filter((item): item is Opportunity => Boolean(item));
}

type CollectedRow = { record?: Record<string, any> };

// Warm-instance last-known-good snapshot. The cache is deliberately short-lived;
// normalize() still rechecks deadlines and verification age on every response.
let lastKnownGoodRows: CollectedRow[] | null = null;
let lastKnownGoodAt = 0;
const LAST_KNOWN_GOOD_MS = 5 * 60 * 1000;

async function collected(): Promise<Opportunity[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  try {
    const endpoint = new URL("/rest/v1/collected_opportunities", url);
    endpoint.searchParams.set("select", "record");
    endpoint.searchParams.set("status", "eq.live");
    endpoint.searchParams.set("order", "deadline.asc.nullslast");
    endpoint.searchParams.set("limit", String(CATALOGUE_LIMIT));

    const response = await fetch(endpoint, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      next: { revalidate: 180 },
      signal: AbortSignal.timeout(CATALOGUE_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Supabase catalogue HTTP ${response.status}`);
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error("Supabase catalogue response was not an array");

    const rows = payload.filter((row): row is CollectedRow =>
      Boolean(row) &&
      typeof row === "object" &&
      "record" in row &&
      Boolean(row.record) &&
      typeof row.record === "object" &&
      !Array.isArray(row.record),
    );
    lastGoodRows = rows;
    lastGoodAt = Date.now();
    return normalizeRows(rows);
  } catch (error) {
    const snapshotAge = lastGoodAt ? Date.now() - lastGoodAt : Infinity;
    if (lastGoodRows && snapshotAge <= LAST_GOOD_MAX_AGE_MS) {
      console.warn("Runtime opportunity catalogue refresh failed; serving a recent last-known-good snapshot", {
        ageMs: snapshotAge,
        error,
      });
      return normalizeRows(lastGoodRows);
    }
    console.error("Runtime opportunity catalogue unavailable; serving editorial catalogue only", error);
    return [];
  }
}

/** Runtime public catalogue. Editorial GitHub records always win slug/official-page conflicts. */
export async function getRuntimeOpportunities(): Promise<Opportunity[]> {
  const editorial = OPPORTUNITIES;
  const editorialSlugs = new Set(editorial.map((item) => item.slug));
  const editorialOfficial = new Set(editorial.map((item) => offKey(item.officialUrl)));
  const machine = (await collected()).filter((item) => !editorialSlugs.has(item.slug) && !editorialOfficial.has(offKey(item.officialUrl)));
  return [...editorial, ...machine].sort((a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999"));
}

export async function getRuntimeOpportunity(slug: string): Promise<Opportunity | undefined> {
  return (await getRuntimeOpportunities()).find((item) => item.slug === slug || item.id === slug);
}
