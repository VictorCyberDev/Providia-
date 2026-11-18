// Generate the global letterhead catalog from explicitly reviewed institution records.
// Usage: node scripts/build-letterheads-global.mjs
// Unverified research candidates are deliberately excluded.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const sourceDir = "docs/research/letterheads-global/verified";
const target = "src/data/letterheads-global.ts";
const allowed = new Set(["IN","US","GB","PK","CA","CN","DE","AU","GH","ZA"]);
const layoutAllowed = new Set(["centered", "left", "band"]);
const hex = /^#[0-9a-f]{6}$/i;
const websiteHost = (raw) => { try { return new URL(raw).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const approved = [];
const errors = [];
const ids = new Set();
const candidates = existsSync(sourceDir) ? readdirSync(sourceDir).filter((f) => f.endsWith(".json")) : [];
for (const file of candidates) {
  const raw = JSON.parse(readFileSync(join(sourceDir, file), "utf8"));
  for (const record of Array.isArray(raw) ? raw : (raw.records ?? [])) {
    const key = record?.id ?? `${file}:unknown`;
    const fail = (msg) => errors.push(`${file}: ${key}: ${msg}`);
    if (!allowed.has(record.country)) { fail("invalid or out-of-scope country"); continue; }
    if (!/^[a-z]{2}-[a-z0-9-]+$/.test(record.id ?? "") || !record.id.startsWith(record.country.toLowerCase() + "-")) { fail("invalid country-prefixed ID"); continue; }
    if (ids.has(record.id)) { fail("duplicate ID"); continue; }
    if (typeof record.institution !== "string" || !record.institution.trim()) { fail("missing institution"); continue; }
    if (!record.reviewedBy || !/^\d{4}-\d{2}-\d{2}$/.test(record.reviewedAt ?? "")) { fail("missing reviewer/date"); continue; }
    // A public logo/brand guide does not grant authorization to simulate institutional stationery.
    if (record.stationeryAuthorization !== "approved" || !/^https:\/\//.test(record.authorizationEvidenceUrl ?? "")) { fail("missing written official-stationery authorization evidence"); continue; }
    const sources = Array.isArray(record.sources) ? record.sources.filter((s) => /^https:\/\//.test(s)) : [];
    if (new Set(sources).size < 2) { fail("requires 2 distinct HTTPS source URLs"); continue; }
    const officialHost = websiteHost(record.officialWebsite);
    if (!officialHost || !sources.some((s) => websiteHost(s) === officialHost || websiteHost(s).endsWith("." + officialHost))) {
      fail("at least 1 source must be on the official institution domain"); continue;
    }
    if (!Array.isArray(record.addressLines) || !record.addressLines.length || !record.addressLines.every((s) => typeof s === "string" && s.trim())) { fail("missing addressLines"); continue; }
    if (!hex.test(record.colors?.primary ?? "") || !hex.test(record.colors?.accent ?? "")) { fail("invalid colors"); continue; }
    if (!layoutAllowed.has(record.layout)) { fail("invalid layout"); continue; }
    if (!(record.crest?.kind === "image" && /^https:\/\//.test(record.crest.src ?? "")) && !(["shield","seal","book"].includes(record.crest?.kind) && record.crest.monogram)) { fail("invalid crest"); continue; }
    ids.add(record.id);
    const { reviewedAt, reviewedBy, officialWebsite, stationeryAuthorization, authorizationEvidenceUrl, ...lh } = record;
    approved.push({ ...lh, website: officialHost, source: "Reviewed institution and registry sources", sources, updatedAt: reviewedAt, sample: false });
  }
}
if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
else {
  approved.sort((a,b) => a.country.localeCompare(b.country) || a.institution.localeCompare(b.institution));
  writeFileSync(target, `/** Generated global institution letterheads. Do not edit by hand. */\nimport type { Letterhead } from "./letterheads";\nexport const GLOBAL_LETTERHEADS: Letterhead[] = ${JSON.stringify(approved, null, 2)};\n`);
  console.log(`Generated ${approved.length} reviewed global letterheads across ${new Set(approved.map(x=>x.country)).size} countries`);
}
