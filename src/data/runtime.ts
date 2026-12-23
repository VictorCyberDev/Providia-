/* eslint-disable @typescript-eslint/no-explicit-any -- Legacy dynamic catalogue shape; tracked for typed schema migration. */
import "server-only";
import { OPPORTUNITIES } from "./opportunities";
import { countryCodeFromName } from "./countries";
import type { Field, Funding, Level, Opportunity, OpportunityType, Requirement, Verification } from "./types";

const LEVELS = new Set<Level>(["secondary", "undergraduate", "postgraduate"]);
const FIELDS = new Set<Field>(["engineering", "medicine", "law", "business", "science", "computing", "arts", "any"]);
const FUNDING = new Set<Funding>(["full", "partial", "stipend", "travel", "non_monetary", "unknown"]);
const DOCS = new Set(["waec", "jamb", "cgpa-slip", "transcript", "student-id", "passport", "english-test", "cv", "recommendation", "statement", "proof-of-funds", "admission-letter", "research-proposal", "state-of-origin", "other"]);
const TYPES = new Set<OpportunityType>(["scholarship", "bursary", "fellowship", "grant", "award", "competition", "internship", "graduate_programme", "graduate_program", "traineeship", "apprenticeship", "job", "accelerator", "research_opportunity", "research", "exchange", "training", "conference", "other"]);
const AFRICA = "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW".split(" ");
const EUROPE = "AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA".split(" ");
const AMERICAS = "AR BS BB BZ BO BR CA CL CO CR CU DM DO EC SV GD GT GY HT HN JM MX NI PA PY PE KN LC VC SR TT US UY VE".split(" ");
const OCEANIA = "AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU".split(" ");
const LEVEL_LABEL: Record<Level, string> = { secondary: "Secondary school", undergraduate: "Undergraduate", postgraduate: "Postgraduate" };
const normalizeLevel = (value: unknown): Level | null => {
  if (typeof value !== "string") return null;
  if (LEVELS.has(value as Level)) return value as Level;
  const v = value.toLowerCase();
  if (/(phd|doctoral|doctorate|postdoctoral|master|mmed|mba|postgraduate|graduate)/.test(v)) return "postgraduate";
  if (/(bachelor|undergraduate|undergrad|first degree|college)/.test(v)) return "undergraduate";
  if (/(secondary|high school|school student)/.test(v)) return "secondary";
  return null;
};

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
  const domainKind = record.domain && typeof record.domain === "object" ? (record.domain as Record<string, unknown>).kind : undefined;
  if (typeof domainKind === "string" && TYPES.has(domainKind as OpportunityType)) return { type: domainKind as OpportunityType, typeSource: "official" };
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
  const source = String(record.officialUrl ?? "");
  const confirmed = (condition: boolean, why: string) => condition
    ? { status: "confirmed" as const, checkedAt: lastVerified, source, method: "collector" as const, evidence }
    : { status: "unconfirmed" as const, checkedAt: lastVerified, source, method: "collector" as const, evidence: why };
  const amountText = String(record.amountText ?? "");
  const funding = String(record.funding ?? "unknown");
  const applicationUrl = String(record.applicationUrl ?? "");
  const hasEligibility = Boolean(
    record.eligibilityNote ||
    (Array.isArray(record.eligibleCountries) && record.eligibleCountries.length) ||
    (Array.isArray(record.eligibleNationalities) && record.eligibleNationalities.length) ||
    (Array.isArray(record.eligibleResidencies) && record.eligibleResidencies.length) ||
    (Array.isArray(record.eligibilityRegions) && record.eligibilityRegions.length)
  );
  const base: Verification = {
    officialSource: confirmed(/^https:\/\//.test(source) && Array.isArray(record.sources) && record.sources.length >= (record.strictVerified === true ? 1 : 2), "No sufficient official source evidence recorded"),
    applicationPortal: /^https:\/\//.test(applicationUrl) ? confirmed(true, "") : { status: "unchecked" },
    deadline: confirmed(Boolean(record.deadline) && !record.deadlineUnconfirmed, "No fixed closing date is confirmed on the official page"),
    funding: confirmed(funding !== "unknown" && Boolean(amountText) && !/not stated|not specified|not confirmed|check the official/i.test(amountText), "Funding details are not confirmed on the official page"),
    eligibility: confirmed(hasEligibility, "Eligibility details are not fully stated on the official page"),
    provider: confirmed(Boolean(record.provider), "The provider isn’t named on the official page"),
  };
  const later = record.verification && typeof record.verification === "object" ? record.verification : {};
  for (const key of Object.keys(base) as Array<keyof Verification>) if (later[key]?.status) base[key] = later[key];
  return base;
}

function countryCodesFromEligibilityNote(note: string): string[] {
  const found = new Set<string>();
  const list = note.match(/eligible countries:\s*(\[[^\]]+\])/i);
  if (list?.[1]) {
    try {
      const parsed: unknown = JSON.parse(list[1]);
      if (Array.isArray(parsed)) for (const value of parsed) if (typeof value === "string") {
        const code = countryCodeFromName(value);
        if (code) found.add(code);
      }
    } catch { /* an unparseable list stays unknown */ }
  }
  const restricted = note.match(/(?:nationals?|citizens?)\s+(?:and permanent residents\s+)?of\s+(.+?)(?:\s+only\b|;|\.|$)/i);
  if (restricted?.[1]) {
    for (const value of restricted[1].replace(/\s+or\s+/gi, ",").split(",")) {
      const code = countryCodeFromName(value.trim());
      if (code) found.add(code);
    }
  }
  return [...found];
}
function countryCodesFromResidencyText(note: string): string[] {
  const found = new Set<string>();
  const restricted = note.match(/(?:permanent\s+)?residents?\s+(?:of|in)\s+(.+?)(?:\s+only\b|;|\.|$)/i);
  if (restricted?.[1]) {
    for (const value of restricted[1].replace(/\s+or\s+/gi, ",").split(",")) {
      const code = countryCodeFromName(value.trim());
      if (code) found.add(code);
    }
  }
  const direct = countryCodeFromName(note.trim());
  if (direct) found.add(direct);
  return [...found];
}

function normalize(record: Record<string, any>): Opportunity | null {
  const now = today();
  if (record.status === "expired" || record.status === "rejected") return null;
  const slug = typeof record.slug === "string" ? record.slug : "";
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) return null;
  const officialUrl = typeof record.officialUrl === "string" ? record.officialUrl : "";
  if (!/^https:\/\//.test(officialUrl)) return null;
  const sources = Array.isArray(record.sources) ? record.sources.filter((value: unknown): value is string => typeof value === "string" && /^https?:\/\//.test(value)) : [];
  // Unverified records remain renderable as noindex pages; publication is controlled by the strict trust gate.\n  // Do not turn a missing second source into a 404 or silently erase an existing URL.
  const deadline = typeof record.deadline === "string" ? record.deadline : "";
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return null;
  if (deadline && deadline < now) return null;
  if (!deadline && !record.deadlineUnconfirmed) return null;

  const levels = [...new Set((Array.isArray(record.levels) ? record.levels : []).map(normalizeLevel).filter((value): value is Level => Boolean(value)))];
  const fields = (Array.isArray(record.fields) ? record.fields : []).filter((value: unknown): value is Field => typeof value === "string" && FIELDS.has(value as Field));

  const funding: Funding = FUNDING.has(record.funding as Funding) ? record.funding as Funding : "unknown";
  const requirements: Requirement[] = (Array.isArray(record.requirements) ? record.requirements : [])
    .filter((item: any) => item && DOCS.has(item.doc))
    .map((item: any) => ({ doc: item.doc, label: String(item.label ?? item.doc), status: item.status === "confirmed" ? "confirmed" : "verify", ...(item.min && typeof item.min === "object" ? { min: item.min } : {}) }));
  const lastVerified = String(record.lastVerified || record.addedAt || now);
  const addedAt = String(record.addedAt || record.createdAt || lastVerified || now);
  const badges: Opportunity["badges"] = age(addedAt) <= 7 ? ["new"] : record.updatedAt && record.updatedAt !== addedAt && age(String(record.updatedAt)) <= 7 ? ["updated"] : [];
  const destinationNames = Array.isArray(record.destinationNames) ? record.destinationNames.filter((v: unknown): v is string => typeof v === "string" && v.trim().length > 0) : [];
  const hostRaw = String(record.hostCountry || "XX").toUpperCase();
  const destinationCode = destinationNames.length === 1 ? countryCodeFromName(destinationNames[0]!) : undefined;
  const host = hostRaw !== "XX" ? hostRaw : destinationCode ?? "XX";
  const explicitCountries = [
    ...(Array.isArray(record.eligibleCountries) ? record.eligibleCountries : []),
    ...(Array.isArray(record.eligibleNationalities) ? record.eligibleNationalities : []),
  ].map((value: unknown) => typeof value === "string" ? countryCodeFromName(value) : undefined)
    .filter((value: string | undefined): value is string => Boolean(value));
  const eligibilityNote = String(record.eligibilityNote ?? "");
  const noteCountries = countryCodesFromEligibilityNote(eligibilityNote);
  const eligibleCountries = record.eligibleCountries === "any" ? "any" : [...new Set([...explicitCountries, ...noteCountries])];
  const rawResidencies = Array.isArray(record.eligibleResidencies) ? record.eligibleResidencies.filter((value: unknown): value is string => typeof value === "string") : [];
  const eligibleResidencies = [...new Set([...rawResidencies.flatMap(countryCodesFromResidencyText), ...countryCodesFromResidencyText(eligibilityNote)])];
  const eligibilityScope = ["worldwide", "nationality_restricted", "residency_restricted", "region_restricted", "programme_restricted", "unknown"].includes(String(record.eligibilityScope))
    ? record.eligibilityScope as Opportunity["eligibility"]["scope"]
    : undefined;
  const fundingComponents = Array.isArray(record.fundingComponents)
    ? record.fundingComponents.filter((item: any) => item && typeof item === "object" && item.value !== undefined)
        .map((item: any) => ({ component: String(item.component ?? "coverage"), value: String(item.value) }))
    : [];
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
    trust: record.strictVerified === true && age(lastVerified) <= 21 ? "verified" : "unverified",
    country: host,
    continent: continentOf(host),
    ...(destinationNames.length ? { destinationNames } : {}),
    ...(Array.isArray(record.fields) ? { subjectTags: record.fields.filter((v: unknown): v is string => typeof v === "string" && v !== "any") } : {}),
    ...(fundingComponents.length ? { fundingComponents } : {}),
    levels,
    fields: fields.length ? fields : ["any"],
    funding,
    amountText: String(record.amountText ?? ""),
    ...(record.opens ? { opens: String(record.opens) } : {}),
    deadline,
    ...(record.deadlineUnconfirmed === true ? { deadlineUnconfirmed: true } : {}),
    ...(record.deadlineNote ? { deadlineNote: String(record.deadlineNote) } : {}),
    badges,
    ...(record.minCgpa?.value && record.minCgpa?.scale ? { minCgpa: record.minCgpa } : {}),
    eligibility: {
      countries: eligibleCountries,
      ...(record.eligibilityNote ? { note: String(record.eligibilityNote) } : {}),
      ...(eligibilityScope ? { scope: eligibilityScope } : {}),
      nationalities: eligibleCountries === "any" ? [] : eligibleCountries,
      residencies: eligibleResidencies,
      ...(Array.isArray(record.eligibilityRegions) ? { regions: record.eligibilityRegions.filter((v: unknown): v is string => typeof v === "string") } : {}),
    },
    requirements,
    ...(record.statementPrompt?.prompt ? { statementPrompt: { prompt: String(record.statementPrompt.prompt), ...(Number(record.statementPrompt.words) > 0 ? { words: Number(record.statementPrompt.words) } : {}) } } : {}),
    officialUrl,
    ...(typeof record.applicationUrl === "string" && /^https:\/\//.test(record.applicationUrl) ? { applicationUrl: record.applicationUrl } : {}),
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
      kicker: `${destinationNames.length ? destinationNames.join(" · ") : place(host)}${levels.length ? ` · ${levels.map((level) => LEVEL_LABEL[level]).join(" · ")}` : ""}`,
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
      request("public_verified_opportunity_catalogue"),
      fetch(`${url}/rest/v1/collected_opportunities?select=record&status=eq.live&limit=2000`, {
        headers, cache: "no-store", signal: AbortSignal.timeout(20_000),
      }),
    ]);
    if (!publishedResponse.ok) throw new Error(`Verified catalogue HTTP ${publishedResponse.status}`);
    const publishedRows = await publishedResponse.json() as Array<{ record?: Record<string, any> }>;
    const published = publishedRows.map((row) => row.record ? normalize(row.record) : null)
      .filter((item): item is Opportunity => Boolean(item));
    let legacy: Opportunity[] = [];
    if (collectedResponse.ok) {
      const rows = await collectedResponse.json() as Array<{ record?: Record<string, any> }>;
      legacy = rows.map((row) => row.record ? normalize(row.record) : null)
        .filter((item): item is Opportunity => Boolean(item));
    } else {
      console.error("Legacy collected-opportunity feed unavailable", collectedResponse.status);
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
