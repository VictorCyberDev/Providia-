/* eslint-disable @typescript-eslint/no-explicit-any -- collector records are untrusted JSON and are validated field-by-field before becoming Opportunity objects */
import "server-only";

import { OPPORTUNITIES } from "@/data/opportunities";
import type { Field, Funding, Level, Opportunity, OpportunityType, Requirement, Verification } from "@/data/types";
import { adminDb } from "@/lib/collector/db";

const LEVELS = new Set<Level>(["secondary", "undergraduate", "postgraduate"]);
const FIELDS = new Set<Field>(["engineering", "medicine", "law", "business", "science", "computing", "arts", "any"]);
const FUNDING = new Set<Funding>(["full", "partial", "stipend", "travel"]);
const DOCS = new Set(["waec", "jamb", "cgpa-slip", "transcript", "student-id", "passport", "english-test", "cv", "recommendation", "statement", "proof-of-funds", "admission-letter", "research-proposal", "state-of-origin"]);
const TYPES = new Set<OpportunityType>(["scholarship", "fellowship", "internship", "competition", "research", "graduate_program", "grant", "apprenticeship", "traineeship", "accelerator", "job", "other"]);
const AFRICA = new Set("DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW".split(" "));
const EUROPE = new Set("AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA".split(" "));
const AMERICAS = new Set("AR BS BB BZ BO BR CA CL CO CR CU DM DO EC SV GD GT GY HT HN JM MX NI PA PY PE KN LC VC SR TT US UY VE".split(" "));
const OCEANIA = new Set("AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU".split(" "));
const LEVEL_LABEL: Record<Level, string> = { secondary: "Secondary school", undergraduate: "Undergraduate", postgraduate: "Postgraduate" };

function continentOf(code: string): Opportunity["continent"] {
  if (AFRICA.has(code)) return "africa";
  if (EUROPE.has(code)) return "europe";
  if (AMERICAS.has(code)) return "americas";
  if (OCEANIA.has(code)) return "oceania";
  return code && code !== "XX" ? "asia" : "unknown";
}

function canonicalOfficialUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = "";
    url.search = "";
    url.hostname = url.hostname.replace(/^www\./, "").toLowerCase();
    url.pathname = url.pathname.replace(/\/+$/, "").toLowerCase();
    return `${url.hostname}${url.pathname}`;
  } catch {
    return value.toLowerCase();
  }
}

function daysOld(iso: unknown, today: string): number {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return Number.POSITIVE_INFINITY;
  return Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / 86_400_000);
}

function typeOf(raw: Record<string, unknown>): { type: OpportunityType; typeSource: "official" | "title" } {
  if (typeof raw.type === "string" && TYPES.has(raw.type as OpportunityType)) return { type: raw.type as OpportunityType, typeSource: "official" };
  const text = `${String(raw.title ?? "")} ${String(raw.shortTitle ?? "")}`.toLowerCase();
  const pick = (type: OpportunityType) => ({ type, typeSource: "title" as const });
  if (/\bfellow(ship)?s?\b/.test(text)) return pick("fellowship");
  if (/\bintern(ship)?s?\b/.test(text)) return pick("internship");
  if (/\b(prize|competition|challenge|contest|hackathon|olympiad|awards? for)\b/.test(text)) return pick("competition");
  if (/\b(scholarships?|scholars program(me)?|bursar(y|ies)|studentships?|tuition waiver|financial aid|full-cost aid)\b/.test(text)) return pick("scholarship");
  if (/\b(grants?|funding|fund)\b/.test(text)) return pick("grant");
  if (/\b(doctoral|phd|master'?s|graduate) (programme|program|school|training|degree|in)\b/.test(text)) return pick("graduate_program");
  if (/\bresearch\b/.test(text)) return pick("research");
  return pick("other");
}

function verificationOf(raw: Record<string, any>, lastVerified: string): Verification {
  const evidence = "Read from the official page by Providia’s collector";
  const ok = (condition: boolean, fallback: string) => condition
    ? { status: "confirmed" as const, checkedAt: lastVerified, source: String(raw.officialUrl ?? ""), method: "collector" as const, evidence }
    : { status: "unconfirmed" as const, checkedAt: lastVerified, source: String(raw.officialUrl ?? ""), method: "collector" as const, evidence: fallback };
  const amount = String(raw.amountText ?? "");
  const base: Verification = {
    officialSource: ok(/^https:\/\//.test(String(raw.officialUrl ?? "")) && Array.isArray(raw.sources) && raw.sources.length >= 2, "No official page recorded"),
    applicationPortal: { status: "unchecked" },
    deadline: ok(Boolean(raw.deadline) && !raw.deadlineUnconfirmed, "The deadline isn’t confirmed on the official page"),
    funding: ok(Boolean(amount) && !/not stated|not specified|no cash stated|check the official|verify/i.test(amount), "The official page doesn’t state the amount"),
    eligibility: ok(Boolean(raw.eligibleCountries) && (Array.isArray(raw.levels) ? raw.levels.length > 0 : false), "Eligibility isn’t fully stated on the official page"),
    provider: ok(Boolean(raw.provider), "The provider isn’t named on the official page"),
  };
  if (raw.verification && typeof raw.verification === "object") {
    for (const key of Object.keys(base) as Array<keyof Verification>) {
      if (raw.verification[key]?.status) base[key] = raw.verification[key];
    }
  }
  return base;
}

function normalizeCollected(raw: unknown, today: string): Opportunity | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, any>;
  const slug = typeof r.slug === "string" ? r.slug : "";
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  if (!/^https:\/\//.test(String(r.officialUrl ?? ""))) return null;
  if (!Array.isArray(r.sources) || r.sources.filter((x: unknown) => typeof x === "string" && /^https?:\/\//.test(x)).length < 2) return null;
  if (typeof r.deadline !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.deadline) || r.deadline < today) return null;

  const levels = (Array.isArray(r.levels) ? r.levels : []).filter((x: unknown): x is Level => typeof x === "string" && LEVELS.has(x as Level));
  if (!levels.length && !r.career) return null;
  const fields = (Array.isArray(r.fields) ? r.fields : []).filter((x: unknown): x is Field => typeof x === "string" && FIELDS.has(x as Field));
  const funding: Funding = FUNDING.has(r.funding) ? r.funding : "partial";
  const requirements: Requirement[] = (Array.isArray(r.requirements) ? r.requirements : [])
    .filter((q: any) => q && DOCS.has(q.doc))
    .map((q: any) => ({ doc: String(q.doc), label: String(q.label ?? q.doc), status: q.status === "confirmed" ? "confirmed" : "verify", ...(q.min && typeof q.min === "object" ? { min: q.min } : {}) }));
  const lastVerified = typeof r.lastVerified === "string" ? r.lastVerified : typeof r.addedAt === "string" ? r.addedAt : today;
  const addedAt = typeof r.addedAt === "string" ? r.addedAt : today;
  const badges: Opportunity["badges"] = daysOld(addedAt, today) <= 7 ? ["new"] : typeof r.updatedAt === "string" && r.updatedAt !== addedAt && daysOld(r.updatedAt, today) <= 7 ? ["updated"] : [];
  const host = typeof r.hostCountry === "string" ? r.hostCountry.toUpperCase() : "XX";
  const article = r.article && typeof r.article === "object" ? r.article : undefined;
  const articleWords = article ? [article.dek, article.whatYouGet, article.tips, ...(Array.isArray(article.whoFor) ? article.whoFor : []), ...(Array.isArray(article.howToApply) ? article.howToApply : [])].join(" ").trim().split(/\s+/).filter(Boolean).length : 0;
  const domain = r.domain && typeof r.domain === "object" ? r.domain : undefined;
  const eligibilityCountries = r.eligibleCountries === "any" ? "any" : Array.isArray(r.eligibleCountries) ? r.eligibleCountries : r.career ? [] : "any";

  return {
    id: slug,
    slug,
    title: String(r.title ?? slug),
    shortTitle: String(r.shortTitle ?? r.title ?? slug),
    summary: String(r.summary ?? ""),
    provider: String(r.provider ?? ""),
    trust: daysOld(lastVerified, today) <= 21 ? "verified" : "unverified",
    country: host,
    continent: continentOf(host),
    levels,
    fields: fields.length ? fields : ["any"],
    funding,
    amountText: String(r.amountText ?? ""),
    ...(typeof r.opens === "string" ? { opens: r.opens } : {}),
    deadline: r.deadline,
    ...(typeof r.deadlineNote === "string" ? { deadlineNote: r.deadlineNote } : {}),
    badges,
    ...(r.minCgpa?.value && r.minCgpa?.scale ? { minCgpa: r.minCgpa } : {}),
    eligibility: { countries: eligibilityCountries, ...(typeof r.eligibilityNote === "string" ? { note: r.eligibilityNote } : {}) },
    requirements,
    ...(r.statementPrompt?.prompt ? { statementPrompt: { prompt: String(r.statementPrompt.prompt), ...(Number(r.statementPrompt.words) > 0 ? { words: Number(r.statementPrompt.words) } : {}) } } : {}),
    officialUrl: r.officialUrl,
    lastVerified,
    ...typeOf(r),
    verification: verificationOf(r, lastVerified),
    ...(domain ? { domain } : {}),
    ...(r.career && typeof r.career === "object" ? { career: r.career } : {}),
    scamSignals: [],
    sources: r.sources,
    ...(article?.dek ? {
      article: {
        headline: String(r.title ?? slug),
        dek: String(article.dek),
        kicker: `${host === "XX" ? "Online" : host} · ${levels.map((level) => LEVEL_LABEL[level]).join(" · ")}`,
        editor: "Providia collector",
        editorRole: "Checked automatically against the official page",
        authorship: "automated",
        reviewedOn: lastVerified,
        readMinutes: Math.max(2, Math.round(articleWords / 200)),
        whoFor: Array.isArray(article.whoFor) ? article.whoFor.map(String) : [],
        whatYouGet: String(article.whatYouGet ?? r.amountText ?? ""),
        howToApply: Array.isArray(article.howToApply) ? article.howToApply.map(String) : [],
        tips: String(article.tips ?? ""),
        insight: { commonMistake: String(article.commonMistake ?? ""), typicalTimeline: String(article.typicalTimeline ?? "") },
      },
    } : {}),
  };
}

/**
 * Operational catalogue: editorial files are the durable baseline and always win a duplicate collision;
 * live collector rows are read at request time, so publishing/expiry does not require a deployment.
 */
export async function getLiveOpportunities(): Promise<Opportunity[]> {
  const today = new Date().toISOString().slice(0, 10);
  const editorial = OPPORTUNITIES.filter((o) => !o.deadline || o.deadline >= today);
  const slugs = new Set(editorial.map((o) => o.slug));
  const official = new Set(editorial.map((o) => canonicalOfficialUrl(o.officialUrl)));
  try {
    const { data, error } = await adminDb().from("collected_opportunities").select("record").eq("status", "live").gte("deadline", today).limit(2000);
    if (error) throw error;
    const merged = [...editorial];
    for (const row of data ?? []) {
      const opportunity = normalizeCollected(row.record, today);
      if (!opportunity) continue;
      const key = canonicalOfficialUrl(opportunity.officialUrl);
      if (slugs.has(opportunity.slug) || official.has(key)) continue;
      slugs.add(opportunity.slug);
      official.add(key);
      merged.push(opportunity);
    }
    return merged.sort((a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999"));
  } catch (error) {
    console.error("live opportunity catalogue unavailable; serving editorial baseline", error);
    return editorial;
  }
}

export async function getLiveOpportunity(slugOrId: string): Promise<Opportunity | undefined> {
  const all = await getLiveOpportunities();
  return all.find((o) => o.slug === slugOrId || o.id === slugOrId);
}
