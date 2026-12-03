/* eslint-disable @typescript-eslint/no-explicit-any -- Legacy dynamic catalogue shape; tracked for typed schema migration. */
import "server-only";
import { reviewKnownCollectorSnapshot } from "./collector-source-corrections";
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

function verificationOf(record: Record<string, any>): Verification {
  // An HTTPS URL, two captured citations and a current timestamp are not proof of verification.
  // Never synthesize a "confirmed" field without an explicit upstream source decision.
  const unconfirmed = (reason: string) => ({
    status: "unconfirmed" as const,
    ...(record.lastVerified ? { checkedAt: String(record.lastVerified) } : {}),
    source: String(record.officialUrl ?? ""),
    method: "collector" as const,
    evidence: reason,
  });
  const base: Verification = {
    officialSource: unconfirmed("Source links do not establish official-source ownership."),
    applicationPortal: { status: "unchecked" },
    deadline: unconfirmed("Deadline requires a current official-cycle check."),
    funding: unconfirmed("Funding claim requires evidence from the official source."),
    eligibility: unconfirmed("Eligibility rules require evidence from the official source."),
    provider: unconfirmed("Provider identity has not been independently confirmed."),
  };
  const later = record.verification && typeof record.verification === "object" ? record.verification : {};
  const allowed = new Set(["confirmed", "changed", "unconfirmed", "unchecked"]);
  for (const key of Object.keys(base) as Array<keyof Verification>) {
    if (allowed.has(later[key]?.status)) base[key] = later[key];
  }
  return base;
}

/** Certain provider scheme IDs encode the application-cycle year.
 * A new-cycle label pointing at the old provider campaign is unsafe, even with an
 * apparently future deadline: withhold the record until the collector rechecks it.
 * Only enforce this for a provider whose official scheme-code format is confirmed. */
function conflictsWithProviderCampaignCycle(record: Record<string, any>, url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.toLowerCase() !== "candidate.scholastica.ng") return false;
    const code = /^\/schemes\/NNPCLTDSNEPCo(\d{2})\/?$/i.exec(parsed.pathname);
    const advertised = /\b20(\d{2})\b/.exec(String(record.title ?? ""));
    return Boolean(code && advertised && code[1] !== advertised[1]);
  } catch { return false; }
}

const deadlineSafeFromRecord = (record: Record<string, any>) => typeof record.deadline === "string" ? record.deadline : "";

function normalize(raw: Record<string, any>): Opportunity | null {
  const record: Record<string, any> | null = reviewKnownCollectorSnapshot(raw);
  if (!record) return null;
  const now = today();
  if (record.status === "expired" || record.status === "rejected" || record.status === "quarantined") return null;
  const slug = typeof record.slug === "string" ? record.slug : "";
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) return null;
  const officialUrl = typeof record.officialUrl === "string" ? record.officialUrl : "";
  if (!/^https:\/\//.test(officialUrl)) return null;
  if (conflictsWithProviderCampaignCycle(record, officialUrl)) return null;
  // Time-bounded source-review quarantine: this exact 100x Impact 2026/27
  // collector snapshot claimed a 30 Nov 2026 deadline, whereas 100x's official
  // 2026/27 timetable closed applications 10 Nov 2025. A corrected cycle record
  // must pass normal confirmation and will not match the invalid snapshot key.
  if (
    slug === "100x-impact-150000-funding-opportunity-for-high-impact-ventures-2026-2027-cycle" &&
    deadlineSafeFromRecord(record) === "2026-11-30" &&
    /^https:\/\/(?:www\.)?100ximpact\.org\/how-to-apply(?:[/?#]|$)/i.test(officialUrl)
  ) return null;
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
  const verification = verificationOf(record);
  const sourceCheck = verification.officialSource;
  const sourceRecent = sourceCheck.status === "confirmed" &&
    typeof sourceCheck.checkedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sourceCheck.checkedAt) &&
    age(sourceCheck.checkedAt) >= 0 && age(sourceCheck.checkedAt) <= 21 &&
    typeof sourceCheck.source === "string" && /^https:\/\//.test(sourceCheck.source);

  return {
    id: slug,
    slug,
    title: String(record.title ?? slug),
    shortTitle: String(record.shortTitle || record.title || slug),
    summary: String(record.summary ?? ""),
    provider: String(record.provider ?? ""),
    trust: sourceRecent && Boolean(record.lastVerified) && age(lastVerified) >= 0 && age(lastVerified) <= 21 ? "verified" : "unverified",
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
    verification,
    ...(record.career && typeof record.career === "object" ? { career: record.career } : {}),
    ...(record.domain && typeof record.domain === "object" ? { domain: record.domain } : {}),
    scamSignals: [],
    sources,
    ...(article?.dek ? { article: {
      headline: String(record.title ?? slug),
      dek: String(article.dek),
      kicker: `${place(host)} · ${levels.map((level) => LEVEL_LABEL[level]).join(" · ")}`,
      editor: "Providia collector",
      editorRole: "Automatically extracted; check facts with official source",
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

/** Pure normalization entrypoint for deterministic source-truth regression tests. */
export const normalizeCollectedOpportunity = (record: Record<string, any>) => normalize(record);

async function collected(): Promise<Opportunity[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  try {
    const response = await fetch(`${url}/rest/v1/collected_opportunities?select=record&status=eq.live&limit=2000`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`Supabase catalogue HTTP ${response.status}`);
    const rows = await response.json() as Array<{ record?: Record<string, any> }>;
    return rows.map((row) => row.record ? normalize(row.record) : null).filter((item): item is Opportunity => Boolean(item));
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
