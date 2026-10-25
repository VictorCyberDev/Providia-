import { FORBIDDEN_KEYS } from "./jsonld";

/**
 * Structured-data audit for rendered public pages (used by tests/unit/discovery-jsonld.spec.ts on synthetic pages and by
 * tests/discovery-qa.spec.ts on every real page type). It takes the HTML a crawler receives and checks that the JSON-LD
 *   - parses as JSON and is declared with the schema.org context,
 *   - uses only types from an allow-list of schema.org types Providia can truthfully emit,
 *   - makes none of the claims Providia cannot substantiate (ratings, offers, accreditation, credentials, outcomes, salary, awards),
 *   - has the required properties of the type (a Course needs a name, a description and a named provider),
 *   - carries a BreadcrumbList whose positions, names and URLs are consistent and whose last crumb is the page itself,
 *   - agrees with what the page shows: the entity name, listed items and FAQ questions are visible text.
 * It reports problems as strings; an empty list means the page passed. It cannot prove JSON-LD is "good", only catch what is wrong.
 */
export const ALLOWED_TYPES = new Set([
  "WebPage", "AboutPage", "CollectionPage", "Article", "Course", "LearningResource", "BreadcrumbList", "ListItem", "ItemList", "Occupation", "DefinedTerm",
  "Organization", "WebSite", "Thing", "SearchAction", "MonetaryGrant", "FAQPage", "Question", "Answer",
]);

export interface StructuredDataContext {
  /** Absolute canonical URL of the page. */
  url: string;
  /** Absolute site origin, e.g. https://providia.app. */
  siteUrl: string;
  /** Pages that must carry a BreadcrumbList. */
  expectBreadcrumb?: boolean;
  /** Pages that must carry JSON-LD at all. */
  expectJsonLd?: boolean;
  now?: Date;
}

export interface StructuredDataReport { problems: string[]; types: string[]; blocks: number }

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&#39;": "'", "&#x27;": "'", "&nbsp;": " ", "&rsquo;": "’", "&lsquo;": "‘", "&ldquo;": "“", "&rdquo;": "”", "&middot;": "·", "&hellip;": "…" };
const decode = (s: string) => s.replace(/&(?:#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m) => {
  if (ENTITIES[m.toLowerCase()]) return ENTITIES[m.toLowerCase()];
  const hex = /^&#x([0-9a-f]+);$/i.exec(m);
  if (hex) return String.fromCodePoint(parseInt(hex[1], 16));
  const dec = /^&#(\d+);$/.exec(m);
  return dec ? String.fromCodePoint(Number(dec[1])) : m;
});
const norm = (s: string) => decode(s).toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** Visible text of an HTML page: everything outside script, style, template and tags. Not a renderer, so hidden text is included (details, sr-only). */
export function visibleText(html: string): string {
  return norm(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<template[\s\S]*?<\/template>|<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " "));
}

export function extractJsonLdBlocks(html: string): string[] {
  return [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
}

const typesOf = (node: Record<string, unknown>): string[] => (Array.isArray(node["@type"]) ? (node["@type"] as unknown[]) : [node["@type"]]).filter((t): t is string => typeof t === "string");
const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const ABSOLUTE = /^https?:\/\/[^\s/]+/;
const ISO_DURATION = /^PT(?=\d)(?:\d+(?:\.\d+)?H)?(?:\d+M)?$/;
const URL_KEYS = new Set(["url", "item", "mainEntityOfPage", "@id", "inDefinedTermSet"]);

export function validateStructuredData(html: string, ctx: StructuredDataContext): StructuredDataReport {
  const problems: string[] = [];
  const types = new Set<string>();
  const blocks = extractJsonLdBlocks(html);
  const text = visibleText(html);
  const title = norm(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  const h1 = norm((/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? "").replace(/<[^>]+>/g, " "));
  const now = ctx.now ?? new Date();
  const siteHost = new URL(ctx.siteUrl).host;
  const visible = (value: unknown) => typeof value === "string" && norm(value).length > 0 && (text.includes(norm(value)));
  const visibleLoosely = (value: string) => visible(value) || norm(value) === title || norm(value) === h1 || title.includes(norm(value)) || norm(value).includes(h1) && h1.length > 8;

  if (!blocks.length) {
    if (ctx.expectJsonLd) problems.push("page has no JSON-LD");
    return { problems, types: [], blocks: 0 };
  }

  const nodes: Array<{ node: Record<string, unknown>; path: string; parentTypes: string[] }> = [];
  const collect = (value: unknown, path: string, parentTypes: string[]) => {
    if (Array.isArray(value)) return value.forEach((v, i) => collect(v, `${path}[${i}]`, parentTypes));
    if (!isObj(value)) return;
    const own = typesOf(value);
    if (own.length) nodes.push({ node: value, path, parentTypes });
    for (const [k, v] of Object.entries(value)) collect(v, `${path}.${k}`, own.length ? own : parentTypes);
  };

  blocks.forEach((raw, i) => {
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch (error) {
      problems.push(`block ${i}: not valid JSON (${error instanceof Error ? error.message : "parse error"})`);
      return;
    }
    if (!isObj(data)) return void problems.push(`block ${i}: top level is not an object`);
    if (data["@context"] !== "https://schema.org") problems.push(`block ${i}: @context must be https://schema.org`);
    collect(data, `$${i}`, []);
  });

  let sawBreadcrumb = false;
  for (const { node, path, parentTypes } of nodes) {
    const own = typesOf(node);
    for (const t of own) {
      types.add(t);
      if (!ALLOWED_TYPES.has(t)) problems.push(`${path}: type ${t} is not in the allowed list of truthful types`);
    }
    const isGrant = own.includes("MonetaryGrant");
    for (const [k, v] of Object.entries(node)) {
      if (FORBIDDEN_KEYS.has(k)) {
        // The organiser named on the page as the funder of its own listing is the one allowed use, and only when the name is visible.
        const allowedFunder = k === "funder" && isGrant && isObj(v) && visible(v.name);
        if (!allowedFunder) problems.push(`${path}.${k}: makes a claim Providia cannot substantiate`);
      }
      if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) problems.push(`${path}.${k}: is empty`);
      if (typeof v === "string" && URL_KEYS.has(k) && k !== "@id" && !ABSOLUTE.test(v)) problems.push(`${path}.${k}: is not an absolute URL`);
      if (typeof v === "string" && /^(dateModified|datePublished)$/.test(k)) {
        const t = Date.parse(v);
        if (!Number.isFinite(t) || !/^\d{4}-\d{2}-\d{2}/.test(v)) problems.push(`${path}.${k}: is not an ISO date`);
        else if (t > now.getTime() + 86_400_000) problems.push(`${path}.${k}: is in the future`);
      }
      if (typeof v === "string" && k === "timeRequired" && !ISO_DURATION.test(v)) problems.push(`${path}.timeRequired: ${v} is not a valid non-zero ISO 8601 duration`);
      if (typeof v === "string" && k === "@id" && ABSOLUTE.test(v) && new URL(v).host !== siteHost) problems.push(`${path}.@id: is not on the site's own host`);
    }

    for (const t of own) {
      if (t === "Course") {
        const topLevel = node.url === ctx.url;
        if (!node.name) problems.push(`${path}: Course needs a name`);
        if (topLevel) {
          if (!node.description) problems.push(`${path}: Course needs a description`);
          if (!isObj(node.provider) || !node.provider.name) problems.push(`${path}: Course needs a provider with a name`);
          if (node.hasCourseInstance || node.offers) problems.push(`${path}: Course must not carry instances or offers`);
          if (!visibleLoosely(String(node.name ?? ""))) problems.push(`${path}: Course name is not visible on the page`);
        } else if (!node.url) problems.push(`${path}: a referenced Course needs a url`);
      }
      if (t === "Article") {
        if (!node.headline) problems.push(`${path}: Article needs a headline`);
        else {
          if (String(node.headline).length > 110) problems.push(`${path}: Article headline is longer than 110 characters`);
          if (!visibleLoosely(String(node.headline))) problems.push(`${path}: Article headline is not visible on the page`);
        }
        if (!node.author && !parentTypes.length) problems.push(`${path}: Article needs an author (the Organization)`);
      }
      if (t === "LearningResource") {
        if (!node.name || !visibleLoosely(String(node.name))) problems.push(`${path}: LearningResource name is missing or not visible`);
        if (node.teaches !== undefined) for (const item of ([] as unknown[]).concat(node.teaches)) if (!visible(item)) problems.push(`${path}: "teaches" entry is not visible on the page: ${String(item).slice(0, 60)}`);
      }
      if (t === "WebPage" || t === "CollectionPage" || t === "AboutPage") {
        if (node.url && node.url !== ctx.url) problems.push(`${path}: url ${String(node.url)} is not the page's canonical URL`);
        if (!node.name) problems.push(`${path}: ${t} needs a name`);
        else if (!visibleLoosely(String(node.name))) problems.push(`${path}: ${t} name is not visible on the page`);
      }
      if (t === "DefinedTerm") {
        if (!node.name || !node.description) problems.push(`${path}: DefinedTerm needs a name and a description`);
        else if (!visible(node.name)) problems.push(`${path}: DefinedTerm name is not visible on the page`);
      }
      if (t === "Occupation" && (!node.name || !visible(node.name))) problems.push(`${path}: Occupation name is missing or not visible`);
      if (t === "Organization" && !node.name) problems.push(`${path}: Organization needs a name`);
      if (t === "ItemList") {
        const items = Array.isArray(node.itemListElement) ? (node.itemListElement as unknown[]) : [];
        if (typeof node.numberOfItems === "number" && node.numberOfItems < items.length) problems.push(`${path}: numberOfItems is smaller than the list`);
        items.forEach((el, i) => {
          if (!isObj(el)) return void problems.push(`${path}.itemListElement[${i}]: not an object`);
          if (el.position !== i + 1 && !(typeof el.position === "number" && i > 0)) problems.push(`${path}.itemListElement[${i}]: position ${String(el.position)} is out of order`);
          if (typeof el.position === "number" && i > 0 && typeof (items[i - 1] as Record<string, unknown>)?.position === "number" && el.position <= ((items[i - 1] as Record<string, unknown>).position as number)) problems.push(`${path}.itemListElement[${i}]: position does not increase`);
          if (!el.url && !el.item) problems.push(`${path}.itemListElement[${i}]: needs a url`);
          if (el.name !== undefined && !visible(el.name)) problems.push(`${path}.itemListElement[${i}]: "${String(el.name).slice(0, 60)}" is not visible on the page`);
        });
      }
      if (t === "BreadcrumbList") {
        sawBreadcrumb = true;
        const items = Array.isArray(node.itemListElement) ? (node.itemListElement as unknown[]) : [];
        if (!items.length) problems.push(`${path}: BreadcrumbList is empty`);
        items.forEach((el, i) => {
          const at = `${path}.itemListElement[${i}]`;
          if (!isObj(el)) return void problems.push(`${at}: not an object`);
          if (el.position !== i + 1) problems.push(`${at}: position must be ${i + 1}`);
          if (!el.name || !visible(el.name)) problems.push(`${at}: crumb "${String(el.name ?? "").slice(0, 60)}" is missing or not visible on the page`);
          if (typeof el.item !== "string" || !ABSOLUTE.test(el.item)) problems.push(`${at}: item must be an absolute URL`);
          else if (new URL(el.item).host !== siteHost) problems.push(`${at}: item leaves the site`);
          if (i === items.length - 1 && el.item !== ctx.url) problems.push(`${at}: the last crumb must be the page itself (${ctx.url}), got ${String(el.item)}`);
        });
        const urls = items.map((el) => (isObj(el) ? el.item : null));
        if (new Set(urls).size !== urls.length) problems.push(`${path}: a crumb URL repeats`);
      }
      if (t === "FAQPage") {
        const qs = Array.isArray(node.mainEntity) ? (node.mainEntity as unknown[]) : [];
        if (!qs.length) problems.push(`${path}: FAQPage has no questions`);
        qs.forEach((q, i) => {
          if (!isObj(q) || !q.name || !isObj(q.acceptedAnswer) || !q.acceptedAnswer.text) return void problems.push(`${path}.mainEntity[${i}]: question or answer is empty`);
          if (!visible(q.name)) problems.push(`${path}.mainEntity[${i}]: question is not visible on the page`);
          if (!visible(q.acceptedAnswer.text)) problems.push(`${path}.mainEntity[${i}]: answer is not visible on the page`);
        });
      }
    }
  }
  if (ctx.expectBreadcrumb && !sawBreadcrumb) problems.push("page has no BreadcrumbList");
  return { problems, types: [...types].sort(), blocks: blocks.length };
}
