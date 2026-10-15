#!/usr/bin/env node
/**
 * Validates the JSON-LD blocks on a running (production-style) server.
 *
 *   node scripts/validate-jsonld.mjs [baseUrl]            default http://localhost:3000
 *
 * Checks every <script type="application/ld+json"> block: valid JSON, @context is https://schema.org, no
 * undefined/null/empty values, absolute URLs, ItemList numbering, and that every listed URL is also a link on the page
 * (markup must match visible content). Pages that must carry a block, and types that must never appear, are below.
 * Country hubs are discovered from .next/prerender-manifest.json (run after `next build`).
 */
import { readFileSync } from "node:fs";

const base = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const FORBIDDEN = new Set(["FAQPage", "Question", "Answer", "Review", "AggregateRating", "Rating", "Offer", "Product", "AggregateOffer"]);

const manifest = JSON.parse(readFileSync(new URL("../.next/prerender-manifest.json", import.meta.url), "utf8"));
const hubs = Object.keys(manifest.routes).filter((r) => /^\/scholarships\/[a-z0-9-]+$/.test(r) && !r.startsWith("/scholarships/for"));

/** path -> top-level @type values expected (any order). */
const EXPECT = new Map([
  ["/scholarships", ["CollectionPage"]],
  ["/about", ["AboutPage"]],
  ["/pricing", ["WebPage"]],
  ["/editorial", ["WebPage"]],
  ["/ai-policy", ["WebPage"]],
  ["/methodology", ["WebPage"]],
  ...hubs.map((h) => [h, ["CollectionPage"]]),
]);
/** Pages that must not gain structured data from R0. */
const NONE = ["/check", "/install", "/contact", "/terms"];

const errors = [];
const fail = (page, msg) => errors.push(`${page}: ${msg}`);

function walk(page, node, path) {
  if (node === undefined || node === null) return fail(page, `${path} is ${node}`);
  if (typeof node === "string") {
    if (node.trim() === "" || /^(undefined|null|NaN)$/.test(node.trim())) fail(page, `${path} has bad string "${node}"`);
    if (/(^|\.)(url|item|logo|@id)$/.test(path) && !/^https?:\/\//.test(node)) fail(page, `${path} is not an absolute URL: ${node}`);
    return;
  }
  if (typeof node === "number") return Number.isFinite(node) || fail(page, `${path} is not finite`);
  if (Array.isArray(node)) return node.forEach((v, i) => walk(page, v, `${path}[${i}]`));
  if (typeof node === "object") for (const [k, v] of Object.entries(node)) walk(page, v, path ? `${path}.${k}` : k);
}

function types(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => types(n, out));
  else if (node && typeof node === "object") {
    for (const t of [].concat(node["@type"] ?? [])) out.push(t);
    Object.values(node).forEach((v) => types(v, out));
  }
  return out;
}

async function blocksOf(path) {
  const res = await fetch(base + path);
  if (res.status !== 200) {
    fail(path, `HTTP ${res.status}`);
    return { blocks: [], html: "" };
  }
  const html = await res.text();
  const raw = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => m[1]);
  const blocks = [];
  for (const r of raw) {
    try {
      blocks.push(JSON.parse(r));
    } catch (e) {
      fail(path, `invalid JSON: ${e.message}`);
    }
  }
  return { blocks, html };
}

let checked = 0;
for (const [path, want] of EXPECT) {
  const { blocks, html } = await blocksOf(path);
  checked++;
  if (!blocks.length) {
    fail(path, "no JSON-LD block");
    continue;
  }
  const tops = [];
  for (const b of blocks) {
    if (b["@context"] !== "https://schema.org") fail(path, `@context is ${JSON.stringify(b["@context"])}`);
    walk(path, b, "");
    tops.push(...[].concat(b["@type"] ?? []));
    for (const t of types(b)) if (FORBIDDEN.has(t)) fail(path, `forbidden type ${t}`);
    for (const list of [b.mainEntity, ...(b["@graph"] ?? [])].filter((x) => x && x["@type"] === "ItemList")) {
      const items = list.itemListElement ?? [];
      if (!(list.numberOfItems >= items.length)) fail(path, `numberOfItems ${list.numberOfItems} < ${items.length} listed`);
      items.forEach((it, i) => {
        if (it.position !== i + 1) fail(path, `ListItem position ${it.position} at index ${i}`);
        const href = new URL(it.url).pathname;
        if (!html.includes(`href="${href}"`)) fail(path, `listed URL ${href} is not linked on the page`);
      });
    }
  }
  for (const t of want) if (!tops.includes(t)) fail(path, `missing top-level @type ${t} (found ${tops.join(",") || "none"})`);
}
for (const path of NONE) {
  const { blocks } = await blocksOf(path);
  checked++;
  if (blocks.length) fail(path, `unexpected JSON-LD (${blocks.length} block)`);
}

console.log(JSON.stringify({ base, pagesChecked: checked, hubsChecked: hubs.length, pages: Object.fromEntries([...EXPECT].filter(([p]) => !p.startsWith("/scholarships/")).map(([p, t]) => [p, t])), errors }, null, 2));
process.exit(errors.length ? 1 : 0);
