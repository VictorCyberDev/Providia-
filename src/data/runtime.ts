/* eslint-disable @typescript-eslint/no-explicit-any -- Legacy dynamic catalogue shape; tracked for typed schema migration. */
import "server-only";
import { OPPORTUNITIES } from "./opportunities";
import type { Field, Funding, Level, Opportunity, OpportunityType, Requirement, Verification } from "./types";

const FIELDS = new Set<Field>(["engineering", "medicine", "law", "business", "science", "computing", "arts", "any"]);
const FUNDING = new Set<Funding>(["full", "partial", "stipend", "travel", "unspecified"]);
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
const continentOf = (country: string): Opportunity["continent"] => {
  const value = country.trim().toUpperCase();
  if (value === "AFRICA" || value === "AFRICAN COUNTRIES") return "africa";
  if (value === "EUROPE") return "europe";
  if (value === "AMERICAS" || value === "NORTH AMERICA" || value === "SOUTH AMERICA") return "americas";
  if (value === "OCEANIA") return "oceania";
  return AFRICA.includes(value) ? "africa" : EUROPE.includes(value) ? "europe" : AMERICAS.includes(value) ? "americas" : OCEANIA.includes(value) ? "oceania" : value && value !== "XX" ? "asia" : "unknown";
};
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
    officialSource: confirmed(/^https:\/\//.test(String(record.officialUrl ?? "")) && Array.isArray(record.sources) && record.sources.length >= (record.strictVerified === true ? 1 : 2), "No sufficient official source evidence recorded"),
    applicationPortal: { status: "unchecked" },
    deadline: record.strictVerified === true ? confirmed(true, "") : confirmed(Boolean(record.deadline) && !record.deadlineUnconfirmed, "The deadline isn’t confirmed on the official page"),
    funding: record.strictVerified === true ? confirmed(true, "") : confirmed(Boolean(amountText) && !/not stated|not specified|no cash stated|check the official/i.test(amountText), "The official page doesn’t state the amount"),
    eligibility: record.strictVerified === true ? confirmed(true, "") : confirmed(Boolean(record.eligibleCountries) && (record.levels ?? []).length > 0, "Eligibility isn’t fully stated on the official page"),
    provider: confirmed(Boolean(record.provider), "The provider isn’t named on the official page"),
  };
  const later = record.verification && typeof record.verification === "object" ? record.verification : {};
  for (const key of Object.keys(base) as Array<keyof Verification>) if (later[key]?.status) base[key] = later[key];
  return base;
}

function normalize(record: Record<string, any>, includeExpired = false): Opportunity | null {
  const now = today();
  if (record.status === "rejected" || (record.status === "expired" && !includeExpired)) return null;
  const slug = typeof record.slug === "string" ? record.slug : "";
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) return null;
  const officialUrl = typeof record.officialUrl === "string" ? record.officialUrl : "";
  if (!/^https:\/\//.test(officialUrl)) return null;
  const sources = Array.isArray(record.sources) ? record.sources.filter((value: unknown): value is string => typeof value === "string" && /^https?:\/\//.test(value)) : [];
  if (sources.length < (record.strictVerified === true ? 1 : 2)) return null;
  const deadline = typeof record.deadline === "string" ? record.deadline : "";
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return null;
  if (deadline && deadline < now && !includeExpired) return null;
  if (!deadline && !record.deadlineUnconfirmed) return null;

  // The editorial/M3 catalogue uses a broader taxonomy than the legacy Explore card model.
  // Translate those valid audience levels instead of silently dropping otherwise-published records.
  const levelAliases: Record<string, Level> = {
    secondary: "secondary", secondary_school: "secondary", high_school: "secondary",
    undergraduate: "undergraduate", bachelor: "undergraduate", bachelors: "undergraduate",
    postgraduate: "postgraduate", post_graduate: "postgraduate", master: "postgraduate", masters: "postgraduate",
    doctoral: "postgraduate", doctorate: "postgraduate", phd: "postgraduate", postdoctoral: "postgraduate",
    research: "postgraduate", professional: "postgraduate", "early-career": "postgraduate", early_career: "postgraduate",
    youth: "undergraduate",
  };
  const rawLevels: string[] = Array.isArray(record.levels) ? record.levels.filter((value: unknown): value is string => typeof value === "string") : [];
  const levels = [...new Set(rawLevels.map((value) => levelAliases[value.toLowerCase()] ?? levelAliases[value.toLowerCase().replace(/-/g, "_")]).filter((value): value is Level => Boolean(value)))];
  // Preserve discoverability for a published, strictly verified record with a newer level label.
  if (!levels.length && rawLevels.length && record.strictVerified === true) levels.push("postgraduate");
  const fields = (Array.isArray(record.fields) ? record.fields : []).filter((value: unknown): value is Field => typeof value === "string" && FIELDS.has(value as Field));
  // A verified competition, grant or other non-degree opportunity can legitimately omit academic level.\n  if (!levels.length && !record.career && record.strictVerified !== true) return null;
  const funding: Funding = FUNDING.has(record.funding as Funding) ? record.funding as Funding : "unspecified";
  const requirements: Requirement[] = (Array.isArray(record.requirements) ? record.requirements : [])
    .filter((item: any) => item && DOCS.has(item.doc))
    .map((item: any) => ({ doc: item.doc, label: String(item.label ?? item.doc), status: item.status === "confirmed" ? "confirmed" : "verify", ...(item.min && typeof item.min === "object" ? { min: item.min } : {}) }));
  const lastVerified = String(record.lastVerified || record.addedAt || now);
  const addedAt = String(record.addedAt || now);
  const badges: Opportunity["badges"] = age(addedAt) <= 7 ? ["new"] : record.updatedAt && record.updatedAt !== addedAt && age(String(record.updatedAt)) <= 7 ? ["updated"] : [];
  const rawHost = String(record.hostCountry || "XX").trim();
  const hostAliases: Record<string, string> = { "UNITED KINGDOM": "GB", "UNITED STATES": "US", "UNITED STATES OF AMERICA": "US", "CHINA": "CN", "SWITZERLAND": "CH", "SOUTH KOREA": "KR", "REPUBLIC OF KOREA": "KR" };
  const host = hostAliases[rawHost.toUpperCase()] ?? rawHost.toUpperCase();
  const article = record.article && typeof record.article === "object" ? record.article : null;
  const words = article ? [article.dek, article.whatYouGet, article.tips, ...(article.whoFor ?? []), ...(article.howToApply ?? [])].join(" ").split(/\s+/).length : 0;
  const inferred = typeOf(record);

  return {
    id: slug,
    slug,
    ...(record.status === "expired" ? { archived: true } : {}),
    title: String(record.title ?? slug),
    shortTitle: String(record.shortTitle || record.title || slug),
    summary: String(record.summary ?? ""),
    provider: String(record.provider ?? ""),
    trust: record.strictVerified === true && age(lastVerified) <= 21 ? "verified" : record.verification && typeof record.verification === "object" && record.verification.officialSource?.status !== "confirmed" ? "unverified" : age(lastVerified) <= 21 ? "verified" : "unverified",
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
    eligibility: { countries: record.eligibleCountries === "any" ? "any" : Array.isArray(record.eligibleCountries) ? record.eligibleCountries : [], ...(record.eligibilityNote ? { note: String(record.eligibilityNote) } : {}) },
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

async function collected(): Promise<Opportunity[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const request = (table: string) => fetch(`${url}/rest/v1/${table}?select=record&limit=2000`, {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  try {
    // The strict-verification view is the authoritative, deployment-free publication feed.
    // It exposes only currently open cycles whose M3 editorial state is strictly verified.
    const [publishedResponse, collectedResponse] = await Promise.all([
      request("public_verified_opportunity_catalogue").catch((error) => {
        console.error("Verified opportunity view unavailable; using the live collected feed", error);
        return null;
      }),
      fetch(`${url}/rest/v1/collected_opportunities?select=record&status=eq.live&limit=2000`, {
        headers, cache: "no-store", signal: AbortSignal.timeout(20_000),
      }).catch((error) => {
        console.error("Live collected-opportunity feed unavailable", error);
        return null;
      }),
    ]);
    let published: Opportunity[] = [];
    if (publishedResponse?.ok) {
      const publishedRows = await publishedResponse.json() as Array<{ record?: Record<string, any> }>;
      published = publishedRows.map((row) => row.record ? normalize(row.record) : null)
        .filter((item): item is Opportunity => Boolean(item));
    } else {
      console.error("Verified opportunity view returned no usable response", publishedResponse?.status ?? "network error");
    }
    let legacy: Opportunity[] = [];
    if (collectedResponse?.ok) {
      const rows = await collectedResponse.json() as Array<{ record?: Record<string, any> }>;
      legacy = rows.map((row) => row.record ? normalize(row.record) : null)
        .filter((item): item is Opportunity => Boolean(item));
    } else {
      console.error("Legacy collected-opportunity feed returned no usable response", collectedResponse?.status ?? "network error");
    }
    const bySlug = new Map<string, Opportunity>();
    for (const item of [...legacy, ...published]) bySlug.set(item.slug, item);
    return [...bySlug.values()];
  } catch (error) {
    console.error("Runtime opportunity catalogue failed; serving editorial catalogue only", error);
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

/** A small, explicit archive set: historical pages with demonstrated organic demand and enough source material to remain useful. */
const INDEXABLE_ARCHIVE_PROGRAMMES = new Set([
  "tiktok-youth-council",
  "tpacolloquium-national-essay-competition",
  "global-frontline-leaders-2027-mental-health-and-psychosocial-support-for-childre",
  "knust-educational-pathways-international",
  "knust-fondazione-edu",
  "writeability-fellows-program-20272028",
  "finnish-dinner-date",
  "sabi-arts-playwright-prize-20262027",
  "the-human-thread-grant",
  "tka-solid-foundations-2027-nigerian-scholarship",
  "better-futures-fellowship",
  "epfl-summer-internship",
  "milliman-opportunity-non-us",
  "milliman-opportunity-us",
  "undp-africa-young-innovates-programme-20262027",
  "university-of-vienna-faculty-of-law-fellowship-programme",
  "purdue-university-summer-undergraduate-research-fellowship",
  "internet-society-fellowship",
]);
const ARCHIVE_LOOKUP_SLUGS = new Set([
  ...INDEXABLE_ARCHIVE_PROGRAMMES,
  "tiktok-youth-council-2027",
  "tpacolloquium-national-essay-competition-2026",
  "knust-educational-pathways-international-2027",
  "knust-fondazione-edu-2027",
  "finnish-dinner-date-2027",
  "sabi-arts-playwright-prize-20262027",
  "the-human-thread-grant-2026",
  "tka-solid-foundations-2027-nigerian-scholarship",
  "better-futures-fellowship-2027",
  "epfl-summer-internship-2027",
  "milliman-opportunity-non-us-2027",
  "milliman-opportunity-us-2027",
  "undp-africa-young-innovates-programme-20262027",
  "university-of-vienna-faculty-of-law-fellowship-programme-2027",
  "purdue-university-summer-undergraduate-research-fellowship-2027",
  "internet-society-fellowship-2027",
]);

export function isKnownOpportunityArchiveSlug(slug: string): boolean {
  return ARCHIVE_LOOKUP_SLUGS.has(slug);
}


export function isIndexableOpportunityArchive(opportunity: Opportunity): boolean {
  const programme = opportunity.domain?.programmeSlug ?? opportunity.slug;
  return opportunity.archived === true && INDEXABLE_ARCHIVE_PROGRAMMES.has(programme);
}

/** Fetch the small, curated set of expired records that have demonstrated search value. */
export async function getRuntimeOpportunityArchives(): Promise<Opportunity[]> {
  const byProgramme = new Map<string, Opportunity>();
  const staticArchives = OPPORTUNITIES
    .filter((item) => INDEXABLE_ARCHIVE_PROGRAMMES.has(item.domain?.programmeSlug ?? item.slug))
    .map((item) => ({ ...item, archived: true }));
  for (const item of staticArchives) {
    byProgramme.set(item.domain?.programmeSlug ?? item.slug, item);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [...byProgramme.values()];

  try {
    const response = await fetch(`${url}/rest/v1/collected_opportunities?select=record,status&status=eq.expired&limit=2000`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      console.error("Historical opportunity archive unavailable", response.status);
      return [...byProgramme.values()];
    }
    const rows = await response.json() as Array<{ record?: Record<string, any>; status?: string }>;
    for (const row of rows) {
      if (!row.record) continue;
      // This call is a fellowship, not an unspecified generic opportunity.
      const record = row.record.slug === "global-frontline-leaders-2027-mental-health-and-psychosocial-support-for-childre"
        ? { ...row.record, type: "fellowship", domain: { ...row.record.domain, kind: "fellowship" } }
        : row.record;
      const item = normalize({ ...record, status: row.status }, true);
      if (!item?.archived || !isIndexableOpportunityArchive(item)) continue;
      const programme = item.domain?.programmeSlug ?? item.slug;
      const previous = byProgramme.get(programme);
      if (!previous || item.deadline > previous.deadline) byProgramme.set(programme, item);
    }
    return [...byProgramme.values()];
  } catch (error) {
    console.error("Historical opportunity archive request failed", error);
    return [...byProgramme.values()];
  }
}

/** Fetch one researched archive by canonical programme slug or its legacy cycle slug. */
export async function getRuntimeOpportunityArchive(programmeSlug: string): Promise<Opportunity | undefined> {
  if (!isKnownOpportunityArchiveSlug(programmeSlug)) return undefined;
  const archived = await getRuntimeOpportunityArchives();
  return archived
    .filter((item) => item.slug === programmeSlug || (item.domain?.programmeSlug ?? item.slug) === programmeSlug)
    .sort((a, b) => b.deadline.localeCompare(a.deadline))[0];
}
