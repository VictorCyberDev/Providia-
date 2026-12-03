// Read-only guard for manually reviewed scholarship candidates.
// CLI: node scripts/scholarship-preflight.mjs YYYY-MM-DD candidates.json inventory.json
// No database client, credentials, filesystem writes, or live status are used.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const LAYERS = ["editorial", "legacy", "collected", "cycles", "programmes", "sources"];
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s)
  && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const titleKey = (s) => String(s ?? "").normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/\b20\d{2}(?:[-/](?:20)?\d{2})?\b/g, " ")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const text = (s) => typeof s === "string" && s.trim().length > 0;
function https(s) {
  try {
    const url = new URL(s);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && url.hostname.includes(".") ? url : null;
  } catch { return null; }
}
function urlKey(s) {
  const url = https(s);
  return url ? (url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/+$/, "")).toLowerCase() : "";
}
function keys(row) {
  return {
    slug: String(row.slug ?? "").toLowerCase(),
    titles: [row.title, ...(Array.isArray(row.aliases) ? row.aliases : [])].map(titleKey).filter(Boolean),
    page: urlKey(row.officialUrl),
  };
}
const matching = (a, b) => Boolean(
  (a.slug && a.slug === b.slug) || (a.page && a.page === b.page) || a.titles.some(t => b.titles.includes(t))
);

export function preflight({ asOf, candidates, inventory }) {
  if (!isDate(asOf) || !Array.isArray(candidates) || !candidates.length) throw new Error("A real UTC review date and non-empty candidates are required");
  if (inventory?.capturedOn !== asOf || !text(inventory.editorialCommit) ||
    LAYERS.some(k => !Array.isArray(inventory.layers?.[k]) || !Number.isSafeInteger(inventory.counts?.[k]) ||
      inventory.counts[k] < 0 || inventory.layers[k].length !== inventory.counts[k] ||
      inventory.layers[k].some(r => !r || typeof r !== "object" || ![r.slug, r.title, r.officialUrl].some(text)))) {
    throw new Error("A same-day complete six-layer inventory with editorial commit and independent counts is required");
  }
  const existing = LAYERS.flatMap(layer => inventory.layers[layer].map(row => ({ layer, key: keys(row) })));
  const batch = candidates.map(c => keys(c ?? {}));
  return candidates.map((candidate, index) => {
    const c = candidate ?? {};
    const errors = [];
    if (!text(c.title) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.slug ?? "") || !text(c.provider)) errors.push("award identity incomplete");
    if (!isDate(c.opens) || !isDate(c.deadline) || c.opens > asOf || c.deadline <= asOf || c.opens >= c.deadline) errors.push("exact currently open dates required; hold same-day deadlines");
    if (!https(c.officialUrl) || !https(c.applicationUrl)) errors.push("valid HTTPS source and application links required");
    if (c.verifiedOn !== asOf || c.portalCheckedOn !== asOf || c.portalStatus !== "open") errors.push("recheck both official terms and open application route");
    const evidence = Array.isArray(c.sources) ? c.sources : [];
    if (evidence.some(s => !https(s)) || new Set(evidence.map(urlKey).filter(Boolean)).size < 2 ||
      !evidence.some(s => urlKey(s) && urlKey(s) === urlKey(c.officialUrl))) errors.push("two distinct official evidence pages including canonical source required");
    if (!["full", "partial", "stipend", "travel"].includes(c.funding) || !text(c.amountText)) errors.push("confirmed funding classification and terms required");
    if (!(c.eligibleCountries === "any" || (Array.isArray(c.eligibleCountries) && c.eligibleCountries.length &&
      c.eligibleCountries.every(code => /^[A-Z]{2}$/.test(code)))) || !text(c.eligibilityNote) ||
      !Array.isArray(c.levels) || !c.levels.length || c.levels.some(l => !["secondary", "undergraduate", "postgraduate"].includes(l))) errors.push("structured eligibility and qualifications required");
    if (!text(c.feeNote) || !text(c.deadlineNote)) errors.push("fee and timing caveats must be explicit");
    if (!text(c.editorialNotes) || !text(c.reviewedBy)) errors.push("source review and editorial summary required");
    for (const {layer} of existing.filter(r => matching(batch[index], r.key))) {
      if (!errors.includes("duplicate in " + layer)) errors.push("duplicate in " + layer);
    }
    if (batch.some((other, i) => i !== index && matching(batch[index], other))) errors.push("duplicate or shared canonical award URL in batch");
    return { slug: c.slug ?? null, title: c.title ?? null, status: errors.length ? "hold" : "review_ready", errors };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , asOf, input, snapshot] = process.argv;
    const read = path => JSON.parse(readFileSync(path, "utf8"));
    const results = preflight({ asOf, candidates: read(input), inventory: read(snapshot) });
    console.log(JSON.stringify({ mode: "dry_run", published: 0, results }, null, 2));
    if (results.some(row => row.status === "hold")) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
