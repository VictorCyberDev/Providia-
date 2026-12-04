#!/usr/bin/env node
/**
 * Verifies the sitemap index and sitemap URLs against a running build.
 *
 * node scripts/verify-sitemap.mjs [probeBaseUrl] (defaults to http://localhost:3000)
 * VERIFY_LIMIT=80 VERIFY_CANONICAL_ORIGIN=https://providia.app node scripts/verify-sitemap.mjs https://providia.app
 *
 * Without VERIFY_CANONICAL_ORIGIN, compare by pathname for local test builds.
 * Supply VERIFY_CANONICAL_ORIGIN for a release: it catches misconfigured
 * NEXT_PUBLIC_SITE_URL on production or on a rehearsal host.
 * VERIFY_COHORT=cohort.json adds EXACT URL membership checks to the sample.
 * Format: [{"path":"/scholarships/example-award","sitemap":"excluded"}]
 * Before: list held/unpublished paths as "excluded"; after release, change
 * approved paths to "required" and add "visibleText" markers for the verified
 * title, deadline and eligibility. Keep held paths "excluded". This tests
 * public HTTP like an anonymous reader; it does not submit pages or prove indexing.
 */
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const CAP = 10_000;
const normalizeText = (s) => s.replace(/\s+/g, " ").trim();
const visibleText = (html) => normalizeText(html
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/<(script|style|template|noscript|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&(amp|nbsp|quot|apos|#39|lt|gt);/gi, (_, entity) => ({
    amp: "&", nbsp: " ", quot: '"', apos: "'", "#39": "'", lt: "<", gt: ">",
  })[entity.toLowerCase()]));

function validateCohort(cohort) {
  if (!Array.isArray(cohort) || cohort.length > 300) throw new Error("cohort must be an array of at most 300 entries");
  const routes = new Map();
  for (const row of cohort) {
    const { path, sitemap, visibleText: markers = [] } = row ?? {};
    if (typeof path !== "string" || !/^\/(?:scholarships|opportunities)\/[a-z0-9][a-z0-9/-]*[a-z0-9]$/.test(path) || path.includes("//")) throw new Error("invalid cohort path");
    if (routes.has(path)) throw new Error("duplicate cohort path: " + path);
    if (!["required", "excluded"].includes(sitemap)) throw new Error("invalid sitemap disposition: " + path);
    if (!Array.isArray(markers) || markers.length > 12 || markers.some((marker) => typeof marker !== "string" || !normalizeText(marker) || marker.length > 240)) throw new Error("invalid visible text assertions: " + path);
    if (sitemap === "excluded" && markers.length) throw new Error("excluded path must not define visible text assertions: " + path);
    routes.set(path, { sitemap, markers: markers.map(normalizeText) });
  }
  return routes;
}
const suffix = (url) => url.pathname + url.search + url.hash;
const locsOf = (xml) => [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((entry) => entry[1].replace(/&amp;/g, "&"));
const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([a-z][a-z0-9:_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+))/gi)].map((a) => [a[1].toLowerCase(), a[2] ?? a[3] ?? a[4]]));
const tagValues = (html, expression, attribute, type, value) => Array.from(html.matchAll(expression), ([tag]) => attributes(tag))
  .filter((tag) => tag[type]?.toLowerCase().split(/\s+/).includes(value))
  .map((tag) => tag[attribute] ?? "");

export async function verifySitemap({
  baseUrl = "http://localhost:3000",
  limit = 0,
  expectedCanonicalOrigin,
  fetchImpl = globalThis.fetch,
  cohort = [],
} = {}) {
  const base = new URL(baseUrl).origin;
  const expected = expectedCanonicalOrigin ? new URL(expectedCanonicalOrigin) : null;
  if (expected && (expected.protocol !== "https:" || expected.username || expected.password || suffix(expected) !== "/")) {
    throw new Error("VERIFY_CANONICAL_ORIGIN must be an HTTPS origin with no path, credentials, query or fragment");
  }
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error("VERIFY_LIMIT must be a non-negative integer");
  const cohortRoutes = validateCohort(cohort);
  const errors = [];
  const warnings = [];
  const fail = (url, message) => errors.push(url + ": " + message);
  const warn = (url, message) => warnings.push(url + ": " + message);
  const fetchPage = (path) => fetchImpl(base + path, { redirect: "manual", signal: AbortSignal.timeout(10_000) });

  const absolute = (loc, context) => {
    try {
      const url = new URL(loc);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
        fail(context, "expected an absolute HTTP(S) URL without credentials, query or fragment: " + loc);
        return null;
      }
      if (expected && url.origin !== expected.origin) fail(context, "expected canonical origin " + expected.origin + ", got " + url.origin + ": " + loc);
      return url;
    } catch {
      fail(context, "invalid absolute URL: " + loc);
      return null;
    }
  };

  const robotsRes = await fetchPage("/robots.txt");
  const robots = await robotsRes.text();
  if (robotsRes.status !== 200) fail("/robots.txt", "HTTP " + robotsRes.status);
  const advertised = [...robots.matchAll(/^\s*sitemap:\s*(\S+)\s*$/gim)].map((m) => m[1]);
  if (advertised.length !== 1 || absolute(advertised[0], "/robots.txt")?.pathname !== "/sitemap.xml") {
    fail("/robots.txt", "expected exactly one absolute Sitemap directive for /sitemap.xml");
  }

  const indexRes = await fetchPage("/sitemap.xml");
  const indexXml = await indexRes.text();
  if (indexRes.status !== 200) fail("/sitemap.xml", "HTTP " + indexRes.status);
  if (!/<sitemapindex(?:\s|>)/.test(indexXml) || /<urlset(?:\s|>)/.test(indexXml)) fail("/sitemap.xml", "must be a sitemapindex, not a urlset");
  const files = locsOf(indexXml);
  if (!files.length) fail("/sitemap.xml", "does not list any sitemap files");
  const filePaths = new Set();
  const seen = new Map();
  const perFile = {};

  for (const file of files) {
    const path = absolute(file, "/sitemap.xml")?.pathname;
    if (!path) continue;
    if (path === "/sitemap.xml" || filePaths.has(path)) {
      fail("/sitemap.xml", "duplicate or self-referential sitemap file: " + path);
      continue;
    }
    filePaths.add(path);
    const res = await fetchPage(path);
    if (res.status !== 200) {
      fail(path, "HTTP " + res.status);
      continue;
    }
    const xml = await res.text();
    if (!/<urlset(?:\s|>)/.test(xml) || /<sitemapindex(?:\s|>)/.test(xml)) fail(path, "must be a urlset");
    const urls = locsOf(xml);
    perFile[path] = urls.length;
    if (urls.length > CAP) fail(path, urls.length + " URLs exceeds the " + CAP + " per-file cap");
    if (!urls.length) fail(path, "is empty");
    for (const loc of urls) {
      const entry = absolute(loc, path);
      if (!entry) continue;
      if (seen.has(entry.pathname)) fail(path, "URL pathname is listed more than once: " + entry.pathname + " (first seen in " + seen.get(entry.pathname).file + ")");
      else seen.set(entry.pathname, { file: path, entry });
    }
  }
  if (!seen.size) fail("/sitemap.xml", "does not contain any valid page URLs");

  let urls = [...seen.values()].map(({ entry }) => entry);
  if (limit && urls.length > limit) {
    const step = urls.length / limit;
    urls = Array.from({ length: limit }, (_, i) => urls[Math.floor(i * step)]);
  }
  const sampled = new Map(urls.map((entry) => [entry.pathname, entry]));
  for (const [path, row] of cohortRoutes) {
    const listing = seen.get(path);
    if (row.sitemap === "excluded") {
      if (listing) fail(path, "excluded cohort URL appears in " + listing.file);
      sampled.delete(path);
    } else if (!listing) fail(path, "required cohort URL is not in the sitemap");
    else sampled.set(path, listing.entry);
  }
  const queue = [...sampled.values()];
  let ok = 0;
  const check = async (entry) => {
    const path = entry.pathname;
    try {
      const res = await fetchPage(path);
      if (res.status !== 200) return fail(path, "HTTP " + res.status + (res.headers.get("location") ? " -> " + res.headers.get("location") : ""));
      if (/\b(?:noindex|none)\b/i.test(res.headers.get("x-robots-tag") ?? "")) return fail(path, "X-Robots-Tag noindex/none");
      const html = await res.text();
      const directives = ["robots", "googlebot", "bingbot"].flatMap((agent) => tagValues(html, /<meta\b[^>]*>/gi, "content", "name", agent));
      if (directives.some((directive) => /\b(?:noindex|none)\b/i.test(directive))) return fail(path, "meta robots noindex/none");
      const tags = tagValues(html, /<link\b[^>]*>/gi, "href", "rel", "canonical");
      if (tags.length > 1) return fail(path, "multiple canonical tags");
      if (!tags.length || !tags[0]) {
        if (expected) return fail(path, "missing canonical tag in strict release mode");
        warn(path, "missing canonical tag");
      } else {
        const canonical = absolute(tags[0], path);
        if (!canonical) return;
        if (canonical.pathname !== path || (expected && canonical.origin !== expected.origin)) return fail(path, "canonical does not match the sitemap URL: " + canonical.href);
      }
      const markers = cohortRoutes.get(path)?.markers ?? [];
      if (markers.length) {
        const visible = visibleText(html);
        const absent = markers.filter((marker) => !visible.includes(marker));
        if (absent.length) return fail(path, "missing server-rendered facts: " + JSON.stringify(absent));
      }
      ok++;
    } catch (error) {
      fail(path, "could not fetch: " + (error instanceof Error ? error.message : String(error)));
    }
  };
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) await check(entry);
  }));

  return {
    base,
    expectedCanonicalOrigin: expected?.origin ?? null,
    sitemapFiles: filePaths.size,
    urlsPerFile: perFile,
    urlsListed: seen.size,
    urlsChecked: sampled.size,
    cohortEntries: cohortRoutes.size,
    verified200Indexable: ok,
    errors,
    warnings,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const report = await verifySitemap({
      baseUrl: process.argv[2],
      limit: Number(process.env.VERIFY_LIMIT || 0),
      expectedCanonicalOrigin: process.env.VERIFY_CANONICAL_ORIGIN,
      cohort: process.env.VERIFY_COHORT ? JSON.parse(await readFile(process.env.VERIFY_COHORT, "utf8")) : [],
    });
    console.log(JSON.stringify(report, null, 2));
    if (report.errors.length) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
