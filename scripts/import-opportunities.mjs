// Splits researched arrays (JSON files) into content/opportunities/<slug>.json.
// Usage: node scripts/import-opportunities.mjs <file.json> [...]
// Skips a record if its slug, the same programme title or the same official page already exists.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = "content/opportunities";
const today = new Date().toISOString().slice(0, 10);
const norm = (s) => (s ?? "").toLowerCase().replace(/\b20\d\d(\/\d\d)?\b|[^a-z]+/g, " ").replace(/\s+/g, " ").trim();
const existing = readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(DIR, f), "utf8")));
const titles = new Set(existing.map((r) => norm(r.shortTitle || r.title)));
const page = (u) => (u ?? "").replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase();
const pages = new Set(existing.map((r) => page(r.officialUrl)));
let added = 0;
for (const file of process.argv.slice(2)) {
  for (const r of JSON.parse(readFileSync(file, "utf8"))) {
    const t = norm(r.shortTitle || r.title);
    if (!r.slug || existsSync(join(DIR, `${r.slug}.json`)) || titles.has(t) || pages.has(page(r.officialUrl))) {
      console.log(`skip duplicate: ${r.title}`);
      continue;
    }
    titles.add(t);
    pages.add(page(r.officialUrl));
    const rec = { status: "live", ...r, addedAt: r.addedAt ?? today, updatedAt: r.updatedAt ?? today, lastVerified: r.lastVerified ?? today };
    writeFileSync(join(DIR, `${r.slug}.json`), `${JSON.stringify(rec, null, 2)}\n`);
    added++;
  }
}
console.log(`imported ${added}`);
