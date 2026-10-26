import { expect, test } from "@playwright/test";
import { extractJsonLdBlocks, validateStructuredData, visibleText } from "../../src/lib/discovery/jsonld-validate";

const SITE = "https://providia.test";
const URL_ = `${SITE}/learn/rag-basics`;
const ctx = { url: URL_, siteUrl: SITE, expectBreadcrumb: true, expectJsonLd: true, now: new Date("2026-10-25T12:00:00Z") };

const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
const page = (body: string, data: unknown, title = "RAG basics | Providia Learn") =>
  `<!doctype html><html lang="en"><head><title>${title}</title>${data === undefined ? "" : ld(data)}</head><body><h1>RAG basics</h1>${body}</body></html>`;

const crumbs = [
  { "@type": "ListItem", position: 1, name: "Learn", item: `${SITE}/learn` },
  { "@type": "ListItem", position: 2, name: "RAG basics", item: URL_ },
];
const course = { "@type": "Course", "@id": `${URL_}#course`, name: "RAG basics", description: "Learn retrieval-augmented generation.", url: URL_, provider: { "@type": "Organization", name: "Providia", url: SITE }, timeRequired: "PT6H", dateModified: "2026-10-20" };
const good = { "@context": "https://schema.org", "@graph": [course, { "@type": "BreadcrumbList", itemListElement: crumbs }] };
const body = "<p>Learn retrieval-augmented generation. Learn</p>";
const check = (data: unknown, html = page(body, data), extra: Partial<typeof ctx> = {}) => validateStructuredData(html, { ...ctx, ...extra }).problems;

test.describe("structured-data validator", () => {
  test("a truthful Course page with a correct BreadcrumbList passes", () => {
    const report = validateStructuredData(page(body, good), ctx);
    expect(report.problems).toEqual([]);
    expect(report.types).toEqual(["BreadcrumbList", "Course", "ListItem", "Organization"]);
  });

  test("text that is HTML-escaped in a script (\\u003c) still parses, and invalid JSON is reported", () => {
    const tricky = { "@context": "https://schema.org", "@type": "WebPage", name: "RAG basics", url: URL_, description: "a </script> b" };
    expect(extractJsonLdBlocks(page(body, tricky))).toHaveLength(1);
    expect(check(tricky, undefined, { expectBreadcrumb: false })).toEqual([]);
    expect(check(undefined, `<html><head><script type="application/ld+json">{ not json</script></head><body><h1>x</h1></body></html>`).join("\n")).toMatch(/not valid JSON/);
  });

  test("Course needs a name, a description and a named provider", () => {
    const without = (key: string) => ({ ...good, "@graph": [Object.fromEntries(Object.entries(course).filter(([k]) => k !== key)), good["@graph"][1]] });
    expect(check(without("description")).join("\n")).toMatch(/Course needs a description/);
    expect(check(without("provider")).join("\n")).toMatch(/Course needs a provider/);
    expect(check(without("name")).join("\n")).toMatch(/Course needs a name/);
    expect(check({ ...good, "@graph": [{ ...course, provider: { "@type": "Organization" } }, good["@graph"][1]] }).join("\n")).toMatch(/Organization needs a name|provider with a name/);
  });

  test("a Course page must not carry offers, instances, ratings, credentials, accreditation, salary or awards", () => {
    for (const claim of [{ offers: { price: 0 } }, { hasCourseInstance: {} }, { aggregateRating: { ratingValue: 5 } }, { hasCredential: "x" }, { accreditation: "x" }, { estimatedSalary: 1 }, { award: "x" }, { review: [] }]) {
      expect(check({ ...good, "@graph": [{ ...course, ...claim }, good["@graph"][1]] }).length, JSON.stringify(claim)).toBeGreaterThan(0);
    }
  });

  test("only allow-listed schema.org types are accepted", () => {
    expect(check({ "@context": "https://schema.org", "@type": "Product", name: "RAG basics" }).join("\n")).toMatch(/type Product is not in the allowed list/);
    expect(check({ "@context": "https://schema.org", "@type": "Review", name: "RAG basics" }).join("\n")).toMatch(/type Review/);
    expect(check({ "@type": "WebPage", name: "RAG basics", url: URL_ }).join("\n")).toMatch(/@context/);
  });

  test("BreadcrumbList: consecutive positions, visible names, absolute on-site URLs, last crumb is the page", () => {
    const bad = (items: unknown[]) => check({ ...good, "@graph": [course, { "@type": "BreadcrumbList", itemListElement: items }] }).join("\n");
    expect(bad([{ ...crumbs[0], position: 2 }, crumbs[1]])).toMatch(/position must be 1/);
    expect(bad([crumbs[0], { ...crumbs[1], item: `${SITE}/learn/other` }])).toMatch(/last crumb must be the page itself/);
    expect(bad([{ ...crumbs[0], name: "Somewhere hidden" }, crumbs[1]])).toMatch(/not visible/);
    expect(bad([{ ...crumbs[0], item: "/learn" }, crumbs[1]])).toMatch(/absolute URL/);
    expect(bad([{ ...crumbs[0], item: "https://evil.example/learn" }, crumbs[1]])).toMatch(/leaves the site/);
    expect(bad([])).toMatch(/BreadcrumbList is empty/);
    expect(check({ "@context": "https://schema.org", "@graph": [course] }).join("\n")).toMatch(/no BreadcrumbList/);
  });

  test("JSON-LD must match the page: entity names, item lists and FAQ text have to be visible", () => {
    const hidden = page("<p>Nothing relevant. Learn</p>", good, "Other title").replace("<h1>RAG basics</h1>", "<h1>Other heading</h1>");
    expect(check(good, hidden).join("\n")).toMatch(/Course name is not visible/);
    const list = { "@context": "https://schema.org", "@type": "ItemList", numberOfItems: 2, itemListElement: [{ "@type": "ListItem", position: 1, url: `${SITE}/a`, name: "Course A" }, { "@type": "ListItem", position: 2, url: `${SITE}/b`, name: "Course B" }] };
    expect(check(list, page("<p>Course A</p>", list), { expectBreadcrumb: false }).join("\n")).toMatch(/"Course B" is not visible/);
    expect(check(list, page("<p>Course A and Course B</p>", list), { expectBreadcrumb: false })).toEqual([]);
    const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: "Is it free?", acceptedAnswer: { "@type": "Answer", text: "Reading is free." } }] };
    expect(check(faq, page("<p>Is it free?</p>", faq), { expectBreadcrumb: false }).join("\n")).toMatch(/answer is not visible/);
    expect(check(faq, page("<p>Is it free? Reading is free.</p>", faq), { expectBreadcrumb: false })).toEqual([]);
  });

  test("lists: numberOfItems may exceed the listed items (first 50 of N) but never undercount, and positions must increase", () => {
    const items = (n: number) => Array.from({ length: n }, (_, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}/p/${i}`, name: `Item ${i}` }));
    const html = (n: number, total: number) => { const d = { "@context": "https://schema.org", "@type": "ItemList", numberOfItems: total, itemListElement: items(n) }; return page(items(n).map((i) => i.name).join(" "), d); };
    expect(check(undefined, html(3, 80), { expectBreadcrumb: false })).toEqual([]);
    expect(check(undefined, html(3, 2), { expectBreadcrumb: false }).join("\n")).toMatch(/numberOfItems is smaller/);
    const skipping = { "@context": "https://schema.org", "@type": "ItemList", itemListElement: [{ "@type": "ListItem", position: 2, url: `${SITE}/a`, name: "Course A" }, { "@type": "ListItem", position: 2, url: `${SITE}/b`, name: "Course B" }] };
    expect(check(skipping, page("Course A Course B", skipping), { expectBreadcrumb: false }).join("\n")).toMatch(/position/);
  });

  test("dates must be ISO and not in the future; durations must be valid and non-zero; empty values are rejected", () => {
    const withCourse = (extra: Record<string, unknown>) => check({ ...good, "@graph": [{ ...course, ...extra }, good["@graph"][1]] }).join("\n");
    expect(withCourse({ dateModified: "2027-03-01" })).toMatch(/in the future/);
    expect(withCourse({ dateModified: "yesterday" })).toMatch(/not an ISO date/);
    expect(withCourse({ timeRequired: "PT0H" })).toMatch(/duration/);
    expect(withCourse({ timeRequired: "6 hours" })).toMatch(/duration/);
    expect(withCourse({ timeRequired: "PT6.5H" })).toBe("");
    expect(withCourse({ teaches: "" })).toMatch(/is empty/);
    expect(withCourse({ url: "/learn/rag-basics" })).toMatch(/absolute URL/);
  });

  test("Article: a headline over 110 characters is reported; the organiser as funder of its own grant is the one allowed funder claim, and only when named on the page", () => {
    const article = (extra: Record<string, unknown>) => ({ "@context": "https://schema.org", "@type": "Article", headline: "RAG basics", mainEntityOfPage: URL_, ...extra });
    expect(check(article({ headline: "RAG basics ".repeat(12) }), page(`<p>${"RAG basics ".repeat(12)}</p>`, null), { expectBreadcrumb: false })).toBeTruthy();
    const grant = (name: string) => article({ about: { "@type": "MonetaryGrant", name: "Grant", funder: { "@type": "Organization", name } } });
    expect(check(grant("Example Trust"), page("<p>Organiser: Example Trust</p>", grant("Example Trust")), { expectBreadcrumb: false })).toEqual([]);
    expect(check(grant("Example Trust"), page("<p>No organiser here</p>", grant("Example Trust")), { expectBreadcrumb: false }).join("\n")).toMatch(/funder: makes a claim/);
    const sponsor = article({ sponsor: { "@type": "Organization", name: "Example Trust" } });
    expect(check(sponsor, page("<p>Example Trust</p>", sponsor), { expectBreadcrumb: false }).join("\n")).toMatch(/sponsor: makes a claim/);
  });

  test("visibleText ignores scripts and styles and decodes entities", () => {
    expect(visibleText(`<style>.a{}</style><script>var x="hidden"</script><p>Fish &amp; chips&nbsp;now</p>`)).toBe("fish & chips now");
  });

  test("a page without JSON-LD only fails when it is required", () => {
    expect(check(undefined, page(body, undefined), { expectJsonLd: false, expectBreadcrumb: false })).toEqual([]);
    expect(check(undefined, page(body, undefined)).join("\n")).toMatch(/no JSON-LD/);
  });
});
