#!/usr/bin/env node
/**
 * Verifies the sitemap INDEX (/sitemap.xml) and every file it lists against a running production-style server.
 *
 *   node scripts/verify-sitemap.mjs [baseUrl]     default http://localhost:3000
 *   VERIFY_LIMIT=500 node scripts/verify-sitemap.mjs ...   check only a spread sample of N URLs (default: every URL)
 *
 * robots.txt must name exactly one sitemap, /sitemap.xml, and it must be a sitemapindex. Every file the index lists must be a
 * urlset with at most 10,000 URLs and no URL may appear twice across the files. Every URL checked: returns 200 with no redirect,
 * is not noindex (meta or X-Robots-Tag), and its canonical points at itself (a missing canonical is a warning). Paths are
 * resolved against baseUrl, so a build whose SITE_URL differs from the server address (for example localhost:3000 baked in,
 * served on another port) still works.
 */
const base = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const LIMIT = Number(process.env.VERIFY_LIMIT || 0);
const CAP = 10_000;
const errors = [];
const warnings = [];
const fail = (u, m) => errors.push(`${u}: ${m}`);
const warn = (u, m) => warnings.push(`${u}: ${m}`);
const pathOf = (u) => {
  const p = new URL(u).pathname;
  return p === "" ? "/" : p;
};
const locsOf = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));

const robots = await (await fetch(`${base}/robots.txt`)).text();
const listed = robots.split(/\r?\n/).filter((l) => /^sitemap:/i.test(l));
if (listed.length !== 1 || !/\/sitemap\.xml\s*$/.test(listed[0])) fail("/robots.txt", `expected exactly one Sitemap line for /sitemap.xml, got ${JSON.stringify(listed)}`);

const indexRes = await fetch(`${base}/sitemap.xml`);
const indexXml = await indexRes.text();
if (indexRes.status !== 200) fail("/sitemap.xml", `HTTP ${indexRes.status}`);
if (!/<sitemapindex/.test(indexXml) || /<urlset/.test(indexXml)) fail("/sitemap.xml", "must be a sitemapindex, not a urlset");
const files = locsOf(indexXml);
if (new Set(files).size !== files.length) fail("/sitemap.xml", "lists a sitemap file twice");

const seen = new Map();
const perFile = {};
for (const file of files) {
  const path = pathOf(file);
  const res = await fetch(base + path);
  if (res.status !== 200) {
    fail(path, `HTTP ${res.status}`);
    continue;
  }
  const xml = await res.text();
  if (!/<urlset/.test(xml) || /<sitemapindex/.test(xml)) fail(path, "must be a urlset");
  const urls = locsOf(xml);
  perFile[path] = urls.length;
  if (urls.length > CAP) fail(path, `${urls.length} URLs exceeds the ${CAP} per-file cap`);
  if (!urls.length) fail(path, "is empty");
  for (const u of urls) seen.set(u, [...(seen.get(u) ?? []), path]);
}
const dupes = [...seen].filter(([, where]) => where.length > 1);
if (dupes.length) fail("sitemaps", `URLs listed more than once: ${dupes.slice(0, 10).map(([u, w]) => `${u} in ${w.join(" and ")}`).join("; ")}${dupes.length > 10 ? " ..." : ""}`);

let urls = [...seen.keys()];
if (LIMIT && urls.length > LIMIT) {
  const step = urls.length / LIMIT;
  urls = Array.from({ length: LIMIT }, (_, i) => urls[Math.floor(i * step)]);
}

let ok = 0;
async function check(loc) {
  const path = pathOf(loc);
  const res = await fetch(base + path, { redirect: "manual" });
  if (res.status !== 200) return fail(path, `HTTP ${res.status}${res.headers.get("location") ? ` -> ${res.headers.get("location")}` : ""}`);
  const html = await res.text();
  if (/noindex/i.test(res.headers.get("x-robots-tag") ?? "")) return fail(path, "X-Robots-Tag noindex");
  const robotsMeta = html.match(/<meta name="robots" content="([^"]*)"/i)?.[1] ?? "";
  if (/noindex/i.test(robotsMeta)) return fail(path, `meta robots ${robotsMeta}`);
  const canonical = html.match(/<link rel="canonical" href="([^"]*)"/i)?.[1];
  if (!canonical) warn(path, "no canonical tag (not canonicalised elsewhere)");
  else if (pathOf(canonical) !== path) return fail(path, `canonical points elsewhere: ${canonical}`);
  ok++;
}
const queue = [...urls];
await Promise.all(Array.from({ length: 8 }, async () => { for (let loc = queue.shift(); loc; loc = queue.shift()) await check(loc); }));

console.log(JSON.stringify({ base, sitemapFiles: files.length, urlsPerFile: perFile, urlsListed: seen.size, urlsChecked: urls.length, verified200Indexable: ok, errors, warnings }, null, 2));
process.exit(errors.length ? 1 : 0);
