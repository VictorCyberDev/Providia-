import type { DiscoveryEntity, EntityIndex } from "./entities";

/**
 * Truthful JSON-LD for the public entities. It describes only what the entity record already states.
 *
 * Deliberately NOT emitted, because Providia cannot substantiate them: aggregateRating, review, offers/price,
 * accreditation, hasCredential / educationalCredentialAwarded, employment outcomes, salary, scholarship awards,
 * and any "partner", "sponsor" or "funder" relationship. `Course` is emitted only for an authored, live Providia course
 * with a title, a description and Providia named as the provider (Google's required Course properties), and carries no
 * offers or course instances. FAQ markup is not emitted.
 */
const ORG = (siteUrl: string) => ({ "@type": "Organization", "@id": `${siteUrl}/#org`, name: "Providia", url: siteUrl });
const duration = (hours: number) => (Number.isFinite(hours) && hours > 0 ? `PT${Math.round(hours * 10) / 10}H`.replace(".0H", "H") : undefined);
const compact = <T extends Record<string, unknown>>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length))) as T;
const relTargets = (e: DiscoveryEntity, rel: string) => e.relationships.filter((r) => r.rel === rel).map((r) => r.target);
const page = (e: DiscoveryEntity, index: EntityIndex) => compact({
  "@type": "WebPage",
  "@id": `${e.canonicalUrl}#webpage`,
  url: e.canonicalUrl,
  name: e.title,
  description: e.summary,
  dateModified: e.updatedAt ?? undefined,
  isPartOf: { "@type": "WebSite", name: "Providia", url: index.siteUrl },
});

/** Returns the JSON-LD graph for the entity's own page, or null when no valid, truthful markup exists for it. */
export function jsonLdFor(entity: DiscoveryEntity, index: EntityIndex): Record<string, unknown> | null {
  if (!entity.hasOwnPage) return null; // cycles and change records share their programme's page and markup
  const siteUrl = index.siteUrl;
  const base = page(entity, index);
  let main: Record<string, unknown> | null;
  switch (entity.type) {
    case "programme": {
      const officialUrl = entity.provenance.sources.find((s) => s.role === "official")?.url;
      main = compact({ ...base, about: compact({ "@type": "Thing", name: entity.title, description: entity.summary, url: officialUrl }) });
      break;
    }
    case "provider":
      main = { ...base, about: { "@type": "Organization", name: entity.title } };
      break;
    case "guide":
      main = compact({
        "@type": "Article", "@id": `${entity.canonicalUrl}#article`, mainEntityOfPage: entity.canonicalUrl, headline: entity.title, description: entity.summary,
        dateModified: entity.updatedAt ?? undefined, author: ORG(siteUrl), publisher: ORG(siteUrl),
      });
      break;
    case "career":
      main = { ...base, about: compact({ "@type": "Occupation", name: entity.title, description: entity.summary, skills: relTargets(entity, "requiresSkill").map((t) => t.title).join(", ") || undefined }) };
      break;
    case "skill":
      main = compact({ "@type": "DefinedTerm", "@id": `${entity.canonicalUrl}#term`, url: entity.canonicalUrl, name: entity.title, description: entity.summary, inDefinedTermSet: relTargets(entity, "competency")[0]?.url });
      break;
    case "competency":
      main = compact({ "@type": "DefinedTerm", "@id": `${entity.canonicalUrl}#term`, url: entity.canonicalUrl, name: entity.title, description: entity.summary });
      break;
    case "course": {
      if (!entity.title.trim() || !entity.summary.trim()) return null;
      main = compact({
        "@type": "Course", "@id": `${entity.canonicalUrl}#course`, url: entity.canonicalUrl, name: entity.title, description: entity.summary,
        provider: ORG(siteUrl), timeRequired: duration(Number(entity.attributes.estimatedHours)), dateModified: entity.updatedAt ?? undefined,
        teaches: relTargets(entity, "teachesSkill").map((t) => t.title).join(", ") || undefined,
        coursePrerequisites: relTargets(entity, "prerequisite").map((t) => ({ "@type": "Course", name: t.title, url: t.url })),
      });
      break;
    }
    case "path":
      main = {
        ...base,
        mainEntity: {
          "@type": "ItemList", name: entity.title, itemListOrder: "https://schema.org/ItemListOrderAscending", numberOfItems: relTargets(entity, "step").length,
          // Positions are consecutive over the steps that are listed: a step whose course is not published is not listed, so the
          // path's own step numbers (which may skip) are not reused.
          itemListElement: entity.relationships.filter((r) => r.rel === "step").sort((x, y) => Number(x.attributes?.position ?? 0) - Number(y.attributes?.position ?? 0)).map((r, i) => ({ "@type": "ListItem", position: i + 1, url: r.target.url, name: r.target.title })),
        },
      };
      break;
    default:
      return null;
  }
  return { "@context": "https://schema.org", ...main };
}

/** Safe for a <script type="application/ld+json"> body: "<" can never close the tag, U+2028/9 never break parsers. */
export const serializeJsonLd = (node: unknown) => JSON.stringify(node).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

export const FORBIDDEN_KEYS = new Set([
  "aggregateRating", "review", "reviews", "rating", "ratingValue", "offers", "price", "priceCurrency", "award", "awards", "accreditation", "accreditedBy",
  "hasCredential", "educationalCredentialAwarded", "occupationalCredentialAwarded", "estimatedSalary", "baseSalary", "salaryCurrency", "sponsor", "funder", "funding",
  "hasCourseInstance", "employmentType",
]);

/** Structural checks used by tests and by the QA spec. Returns problems; empty means acceptable. */
export function validateJsonLd(node: Record<string, unknown>, expected: { url: string; siteUrl: string }): string[] {
  const problems: string[] = [];
  if (node["@context"] !== "https://schema.org") problems.push("missing schema.org @context");
  if (typeof node["@type"] !== "string") problems.push("missing @type");
  const visit = (value: unknown, path: string) => {
    if (Array.isArray(value)) return value.forEach((v, i) => visit(v, `${path}[${i}]`));
    if (!value || typeof value !== "object") return;
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(k)) problems.push(`${path}.${k} makes a claim Providia cannot substantiate`);
      if (v === undefined || v === null || v === "") problems.push(`${path}.${k} is empty`);
      if (typeof v === "string" && (k === "url" || k === "mainEntityOfPage") && !/^https?:\/\/[^\s/]+/.test(v)) problems.push(`${path}.${k} is not an absolute URL`);
      visit(v, `${path}.${k}`);
    }
  };
  visit(node, "$");
  if (node["@type"] === "Course") {
    for (const k of ["name", "description", "provider"]) if (!node[k]) problems.push(`Course is missing ${k}`);
  }
  if (typeof node.url === "string" && node.url !== expected.url) problems.push("url does not match the canonical URL");
  return problems;
}
