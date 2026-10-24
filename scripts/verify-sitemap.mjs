#!/usr/bin/env node
/**
 * Verifies /sitemap.xml against a running production-style server.
 *
 *   node scripts/verify-sitemap.mjs [baseUrl]     default http://localhost:3000
 *
 * Every URL: listed exactly once, returns 200 with no redirect and is not noindex (meta or X-Robots-Tag). Its canonical,
 * when present, must point at itself (a missing canonical is reported as a warning). robots.txt must name only /sitemap.xml. Paths are resolved against baseUrl, so a build whose
 * SITE_URL differs from the server address (for example localhost:3000 baked in, served on another port) still works.
 */
const base = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const errors = [];
const warnings = [];
const fail = (u, m) => errors.push(`${u}: ${m}`);
const warn = (u, m) => warnings.push(`${u}: ${m}`);

const robots = await (await fetch(`${base}/robots.txt`)).text();
const listed = robots.split(/\r?\n/).filter((l) => /^sitemap:/i.test(l));
if (listed.length !== 1 || !/\/sitemap\.xml\s*$/.test(listed[0])) fail("/robots.txt", `expected exactly one Sitemap line for /sitemap.xml, got ${JSON.stringify(listed)}`);

const xml = await (await fetch(`${base}/sitemap.xml`)).text();
const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
const seen = new Map();
for (const l of locs) seen.set(l, (seen.get(l) ?? 0) + 1);
const dupes = [...seen].filter(([, n]) => n > 1);
if (dupes.length) fail("/sitemap.xml", `duplicated: ${dupes.map(([u]) => u).join(", ")}`);
if (!/<urlset/.test(xml) || /<sitemapindex/.test(xml)) fail("/sitemap.xml", "must be a flat urlset");

const pathOf = (u) => {
  const p = new URL(u).pathname;
  return p === "" ? "/" : p;
};
let ok = 0;
for (const loc of seen.keys()) {
  const path = pathOf(loc);
  const res = await fetch(base + path, { redirect: "manual" });
  if (res.status !== 200) {
    fail(path, `HTTP ${res.status}${res.headers.get("location") ? ` -> ${res.headers.get("location")}` : ""}`);
    continue;
  }
  const html = await res.text();
  if (/noindex/i.test(res.headers.get("x-robots-tag") ?? "")) fail(path, "X-Robots-Tag noindex");
  const robotsMeta = html.match(/<meta name="robots" content="([^"]*)"/i)?.[1] ?? "";
  if (/noindex/i.test(robotsMeta)) fail(path, `meta robots ${robotsMeta}`);
  const canonical = html.match(/<link rel="canonical" href="([^"]*)"/i)?.[1];
  if (!canonical) warn(path, "no canonical tag (not canonicalised elsewhere)");
  else if (pathOf(canonical) !== path) fail(path, `canonical points elsewhere: ${canonical}`);
  ok++;
}
console.log(JSON.stringify({ base, urlsInSitemap: locs.length, uniqueUrls: seen.size, verified200Indexable: ok, errors, warnings }, null, 2));
process.exit(errors.length ? 1 : 0);
