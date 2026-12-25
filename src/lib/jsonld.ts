import { SITE_URL } from "@/lib/config";
import { programmeCanonicalPath } from "@/lib/search";

/**
 * schema.org builders for the R0 pages. Each one describes only what the page shows: its own name, its visible
 * list of listings, its visible "Last updated" date. No ratings, reviews, offers or FAQ markup.
 */
export const ORG_ID = `${SITE_URL}/#org`;
const abs = (path: string) => `${SITE_URL}${path}`;

type ListedOpportunity = Parameters<typeof programmeCanonicalPath>[0] & { title: string };

/** First 50 listings, in the order the page shows them. numberOfItems is the full count shown on the page. */
export function itemListNode(items: ListedOpportunity[], name: string) {
  return {
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListOrder: "https://schema.org/ItemListUnordered",
    itemListElement: items.slice(0, 50).map((o, i) => ({ "@type": "ListItem", position: i + 1, url: abs(programmeCanonicalPath(o)), name: o.title })),
  };
}

export function collectionPageLd({ path, name, description, items }: { path: string; name: string; description: string; items: ListedOpportunity[] }) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    description,
    url: abs(path),
    isPartOf: { "@type": "WebSite", name: "Providia", url: SITE_URL },
    mainEntity: itemListNode(items, name),
  };
}

export function webPageLd({ path, name, description, dateModified, type = "WebPage" }: { path: string; name: string; description: string; dateModified?: string; type?: "WebPage" | "AboutPage" }) {
  return {
    "@context": "https://schema.org",
    "@type": type,
    name,
    description,
    url: abs(path),
    ...(dateModified ? { dateModified } : {}),
    isPartOf: { "@type": "WebSite", name: "Providia", url: SITE_URL },
  };
}

/** For /pricing: Rampify/Google expect Product, Offer, PriceSpecification or SoftwareApplication on a pricing page, not plain WebPage.
 * Price is per-market/currency and fetched server-side at checkout time (see src/lib/pricing/server.ts), so it is deliberately left
 * out of this markup rather than risking a stale or wrong-currency price in search results. */
export function softwareApplicationLd({ path, name, description }: { path: string; name: string; description: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name,
    description,
    url: abs(path),
    applicationCategory: "EducationApplication",
    operatingSystem: "Any",
    isPartOf: { "@type": "WebSite", name: "Providia", url: SITE_URL },
  };
}

export function aboutPageLd({ path, name, description, legalName }: { path: string; name: string; description: string; legalName: string }) {
  return {
    ...webPageLd({ path, name, description, type: "AboutPage" }),
    about: { "@type": "Organization", "@id": ORG_ID, name: "Providia", legalName, url: SITE_URL, logo: abs("/icons/icon-512.png") },
  };
}
