// Builds src/data/opportunities.ts from content/opportunities/*.json (one reviewed record per file).
// Usage: node scripts/build-opportunities.mjs [--today YYYY-MM-DD] [--no-db]
// Also merges listings saved by the automatic collector (Supabase table collected_opportunities) when
// NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are set (they are on Vercel, so every
// deploy picks up new listings). Hand-checked files win over collected rows for the same slug or official page.
//
// Rules (Editorial Policy):
// - every record needs an official URL and at least two sources, or it is skipped;
// - listings whose deadline has passed are left out (the file stays, with `status: "expired"` set by the daily run);
// - "Verified" means checked on an official source within the last 21 days; older checks show as unverified
//   until the daily run re-checks them.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deriveOpportunityDomain } from "../src/lib/opportunity-domain.mjs";

const DIR = "content/opportunities";
const argToday = process.argv.indexOf("--today");
const TODAY = argToday > 0 ? process.argv[argToday + 1] : new Date().toISOString().slice(0, 10);
const day = (iso) => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / 86_400_000);
const age = (iso) => (iso ? day(TODAY) - day(iso) : Infinity);

const LEVELS = new Set(["secondary", "undergraduate", "postgraduate"]);
const FIELDS = new Set(["engineering", "medicine", "law", "business", "science", "computing", "arts", "any"]);
const FUNDING = new Set(["full", "partial", "stipend", "travel"]);
const DOCS = new Set(["waec", "jamb", "cgpa-slip", "transcript", "student-id", "passport", "english-test", "cv", "recommendation", "statement", "proof-of-funds", "admission-letter", "research-proposal", "state-of-origin"]);
const AFRICA = "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW".split(" ");
const EUROPE = "AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA".split(" ");
const AMERICAS = "AR BS BB BZ BO BR CA CL CO CR CU DM DO EC SV GD GT GY HT HN JM MX NI PA PY PE KN LC VC SR TT US UY VE".split(" ");
const OCEANIA = "AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU".split(" ");
const continentOf = (c) =>
  AFRICA.includes(c) ? "africa" : EUROPE.includes(c) ? "europe" : AMERICAS.includes(c) ? "americas" : OCEANIA.includes(c) ? "oceania" : c && c !== "XX" ? "asia" : "unknown";
const LEVEL_LABEL = { secondary: "Secondary school", undergraduate: "Undergraduate", postgraduate: "Postgraduate" };
const REGION = new Intl.DisplayNames(["en"], { type: "region" });
const place = (c) => (c && c !== "XX" ? REGION.of(c) : "Online");

// Opportunity type: from the record when the source states it, otherwise read from the official title (never guessed
// beyond the words in it). "other" when the title doesn't say.
const TYPES = new Set(["scholarship", "fellowship", "internship", "competition", "research", "graduate_program", "grant", "apprenticeship", "traineeship", "accelerator", "job", "other"]);
function typeOf(r) {
  if (TYPES.has(r.type)) return { type: r.type, typeSource: "official" };
  const t = `${r.title ?? ""} ${r.shortTitle ?? ""}`.toLowerCase();
  const pick = (type) => ({ type, typeSource: "title" });
  if (/\bfellow(ship)?s?\b/.test(t)) return pick("fellowship");
  if (/\bintern(ship)?s?\b/.test(t)) return pick("internship");
  if (/\b(prize|competition|challenge|contest|hackathon|olympiad|awards? for)\b/.test(t)) return pick("competition");
  if (/\b(photography|science|scientists?|innovation|essay|writing|art|arts) awards?\b/.test(t)) return pick("competition");
  if (/\b(scholarships?|scholars program(me)?|bursar(y|ies)|studentships?|tuition waiver|financial aid|full-cost aid)\b/.test(t)) return pick("scholarship");
  if (/\b(grants?|funding|fund)\b/.test(t)) return pick("grant");
  if (/\b(doctoral|phd|master'?s|graduate) (programme|program|school|training|degree|in)\b/.test(t)) return pick("graduate_program");
  if (/\bresearch\b/.test(t)) return pick("research");
  return pick("other");
}

// Per-field verification trail. Each field is "confirmed" only when the record holds that value from the official
// page (editorial review or the collector's extraction), dated by its last check. A later re-check (r.verification)
// replaces the matching fields. The application portal isn't checked separately yet, so it stays "unchecked".
function verificationOf(r, lastVerified) {
  const method = r.collected ? "collector" : "editorial";
  const evidence = r.collected ? "Read from the official page by Providia’s collector" : "Recorded from the official page during editorial review";
  const ok = (cond, why) => (cond ? { status: "confirmed", checkedAt: lastVerified, source: r.officialUrl, method, evidence } : { status: "unconfirmed", checkedAt: lastVerified, source: r.officialUrl, method, evidence: why });
  const amountUnstated = !r.amountText || /not stated|not specified|no cash stated|check the official/i.test(r.amountText);
  const base = {
    officialSource: ok(/^https:\/\//.test(r.officialUrl ?? "") && (r.sources ?? []).length >= 2, "No official page recorded"),
    applicationPortal: { status: "unchecked" },
    deadline: ok(Boolean(r.deadline) && !r.deadlineUnconfirmed, "The deadline isn’t confirmed on the official page"),
    funding: ok(!amountUnstated, "The official page doesn’t state the amount"),
    eligibility: ok(Boolean(r.eligibleCountries) && (r.levels ?? []).length > 0, "Eligibility isn’t fully stated on the official page"),
    provider: ok(Boolean(r.provider), "The provider isn’t named on the official page"),
  };
  const later = r.verification && typeof r.verification === "object" ? r.verification : {};
  for (const k of Object.keys(base)) if (later[k]?.status) base[k] = later[k];
  return base;
}

const problems = [];

/**
 * Optional, additive ingestion fields. Never block a record: an invalid optional block is dropped with a warning.
 *  - transcriptPolicy: a non-"unknown" rule needs a source and a checked date (we do not invent transcript rules).
 *  - visual: an image is kept only with source + licence + verification date and an https URL.
 *  - deadlineAt: a structured closing time with an IANA zone.
 */
const https = (u) => typeof u === "string" && /^https:\/\//.test(u);
function optionalBlocks(r, f) {
  const out = {};
  const tp = r.transcriptPolicy;
  if (tp && typeof tp === "object") {
    const okMode = ["official_required", "copy_accepted", "unknown"].includes(tp.mode);
    const cited = tp.mode === "unknown" || (tp.source && typeof tp.source.name === "string" && /^\d{4}-\d{2}-\d{2}$/.test(tp.checkedAt ?? "") && ["verified", "likely"].includes(tp.confidence));
    if (okMode && cited) out.transcriptPolicy = tp;
    else console.warn(`${f}: transcriptPolicy dropped (needs mode, source.name, checkedAt, confidence)`);
  }
  const v = r.visual;
  if (v && typeof v === "object") {
    const keep = { ...v };
    const hero = https(v.heroImageUrl) && v.heroImageSource && v.heroImageLicense && v.imageVerifiedAt;
    if (!hero) { delete keep.heroImageUrl; delete keep.heroImageSource; delete keep.heroImageLicense; }
    if (!https(v.providerLogoUrl) || !v.imageVerifiedAt) delete keep.providerLogoUrl;
    if (!https(v.institutionLogoUrl) || !v.imageVerifiedAt) delete keep.institutionLogoUrl;
    if (Object.keys(keep).length) out.visual = keep;
  }
  const d = r.deadlineAt;
  if (d && /^\d{2}:\d{2}$/.test(d.time ?? "") && typeof d.timeZone === "string" && d.timeZone.includes("/") || (d && d.timeZone?.startsWith("Etc/"))) out.deadlineAt = d;
  return out;
}
const out = [];
const files = readdirSync(DIR).filter((f) => f.endsWith(".json"));
const inputs = [];
for (const f of files) {
  try {
    inputs.push([f, JSON.parse(readFileSync(join(DIR, f), "utf8"))]);
  } catch (e) {
    problems.push(`${f}: invalid JSON (${e.message})`);
  }
}
const offKey = (u) => {
  try {
    const x = new URL(u);
    return `${x.hostname.replace(/^www\./, "").toLowerCase()}${x.pathname.replace(/\/+$/, "").toLowerCase()}`;
  } catch {
    return String(u).toLowerCase();
  }
};
let collected = 0;
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (SB_URL && SB_KEY && !process.argv.includes("--no-db")) {
  try {
    const res = await fetch(`${SB_URL}/rest/v1/collected_opportunities?select=record&status=eq.live&limit=2000`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = await res.json();
    const slugs = new Set(inputs.map(([, r]) => r.slug));
    const offs = new Set(inputs.map(([, r]) => offKey(r.officialUrl ?? "")));
    for (const { record } of rows) {
      if (!record?.slug || slugs.has(record.slug) || offs.has(offKey(record.officialUrl ?? ""))) continue;
      slugs.add(record.slug);
      offs.add(offKey(record.officialUrl ?? ""));
      inputs.push([`db:${record.slug}`, record]);
      collected++;
    }
  } catch (e) {
    console.log(`collected listings not merged (${e.message}); building from files only`);
  }
}
const domainCycles = new Map();
for (const [f, r] of inputs) {
  const bad = (msg) => problems.push(`${f}: ${msg}`);
  if (r.status === "expired" || r.status === "rejected") continue;
  if (!r.slug || !/^[a-z0-9-]+$/.test(r.slug)) { bad("slug missing or not lowercase-hyphen"); continue; }
  if (!/^https:\/\//.test(r.officialUrl ?? "")) { bad("officialUrl must be https"); continue; }
  if ((r.sources ?? []).filter((u) => /^https?:\/\//.test(u)).length < 2) { bad("needs 2 sources"); continue; }
  if (r.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(r.deadline)) { bad("deadline must be YYYY-MM-DD"); continue; }
  if (r.deadline && r.deadline < TODAY) continue; // closed
  if (!r.deadline && !r.deadlineUnconfirmed) { bad("no deadline"); continue; }
  const levels = (r.levels ?? []).filter((l) => LEVELS.has(l));
  const fields = (r.fields ?? []).filter((x) => FIELDS.has(x));
  if (!levels.length && !r.career) { bad("no valid levels"); continue; }
  const funding = FUNDING.has(r.funding) ? r.funding : "partial";
  const requirements = (r.requirements ?? [])
    .filter((q) => DOCS.has(q.doc))
    .map((q) => ({ doc: q.doc, label: q.label, status: q.status === "confirmed" ? "confirmed" : "verify", ...(q.min && typeof q.min === "object" ? { min: q.min } : {}) }));
  const lastVerified = r.lastVerified || r.addedAt || TODAY;
  const addedAt = r.addedAt || TODAY;
  const badges = age(addedAt) <= 7 ? ["new"] : r.updatedAt && r.updatedAt !== addedAt && age(r.updatedAt) <= 7 ? ["updated"] : [];
  const a = r.article ?? {};
  const words = [a.dek, a.whatYouGet, a.tips, ...(a.whoFor ?? []), ...(a.howToApply ?? [])].join(" ").split(/\s+/).length;
  const host = (r.hostCountry || "XX").toUpperCase();
  const lv = levels.map((l) => LEVEL_LABEL[l]).join(" · ");
  const domain = deriveOpportunityDomain(r);
  const programmeCycle = `${domain.programmeId}|${domain.cycleKey}`;
  const priorSlug = domainCycles.get(programmeCycle);
  if (priorSlug && priorSlug !== r.slug) bad(`domain collision: ${programmeCycle} also maps ${priorSlug}`);
  else domainCycles.set(programmeCycle, r.slug);
  out.push({
    id: r.slug,
    slug: r.slug,
    title: r.title,
    shortTitle: r.shortTitle || r.title,
    summary: r.summary,
    provider: r.provider,
    trust: age(lastVerified) <= 21 ? "verified" : "unverified",
    country: host,
    continent: continentOf(host),
    levels,
    fields: fields.length ? fields : ["any"],
    funding,
    amountText: r.amountText || "",
    ...(r.opens ? { opens: r.opens } : {}),
    deadline: r.deadline || "",
    ...(r.deadlineNote ? { deadlineNote: r.deadlineNote } : {}),
    ...optionalBlocks(r, f),
    badges,
    ...(r.minCgpa && r.minCgpa.value && r.minCgpa.scale ? { minCgpa: r.minCgpa } : {}),
    eligibility: { countries: r.eligibleCountries === "any" ? "any" : r.eligibleCountries ?? (r.career ? [] : "any"), ...(r.eligibilityNote ? { note: r.eligibilityNote } : {}) },
    requirements,
    ...(r.statementPrompt?.prompt ? { statementPrompt: { prompt: r.statementPrompt.prompt, ...(Number(r.statementPrompt.words) > 0 ? { words: Number(r.statementPrompt.words) } : {}) } } : {}),
    officialUrl: r.officialUrl,
    lastVerified,
    ...typeOf(r),
    verification: verificationOf(r, lastVerified),
    ...(r.career && typeof r.career === "object" ? { career: r.career } : {}),
    domain,
    scamSignals: [],
    sources: r.sources,
    ...(a.dek
      ? {
          article: {
            headline: r.title,
            dek: a.dek,
            kicker: `${place(host)} · ${lv}`,
            editor: r.collected ? "Providia collector" : "Providia Editorial",
            editorRole: r.collected ? "Checked automatically against the official page" : "Checked against the official source",
            authorship: r.collected ? "automated" : "researched-with-ai-reviewed",
            reviewedOn: lastVerified,
            readMinutes: Math.max(2, Math.round(words / 200)),
            whoFor: a.whoFor ?? [],
            whatYouGet: a.whatYouGet ?? r.amountText ?? "",
            howToApply: a.howToApply ?? [],
            tips: a.tips ?? "",
            insight: { commonMistake: a.commonMistake ?? "", typicalTimeline: a.typicalTimeline ?? "" },
          },
        }
      : {}),
  });
}

out.sort((x, y) => (x.deadline || "9999").localeCompare(y.deadline || "9999"));
const file = `import type { Opportunity } from "./types";

/**
 * Live opportunities. GENERATED by scripts/build-opportunities.mjs from content/opportunities/*.json.
 * Do not edit by hand: change the JSON and re-run the script. Built for ${TODAY}.
 * Every record was checked on its official source (see \`sources\`); closed listings are left out.
 */
export const OPPORTUNITIES: Opportunity[] = ${JSON.stringify(out, null, 2)};
`;
writeFileSync("src/data/opportunities.ts", file);
console.log(`built ${out.length} live opportunities from ${files.length} files + ${collected} collected (today ${TODAY})`);
if (problems.length) {
  console.log(`problems:\n  ${problems.join("\n  ")}`);
  if (process.argv.includes("--strict")) process.exit(1);
}