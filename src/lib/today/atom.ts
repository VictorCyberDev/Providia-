import type { NewsroomListing } from "./public";

/**
 * Atom 1.0 feed of newsroom items. Every entry's `updated` is a date a fact on the page was recorded (or, failing that, the date the
 * item was compiled); an item with neither is left out rather than given an invented timestamp.
 */
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const stamp = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00Z` : d);

export function renderAtom(items: NewsroomListing[], siteUrl: string, fallbackUpdated: string): string {
  const dated = items.map((i) => ({ i, when: i.updatedOn ?? i.editionDate })).filter((x): x is { i: NewsroomListing; when: string } => Boolean(x.when));
  const updated = stamp(dated.map((x) => x.when).sort().pop() ?? fallbackUpdated);
  const entries = dated
    .map(({ i, when }) => `<entry><id>${esc(`${siteUrl}/newsroom/${i.slug}`)}</id><title>${esc(i.title)}</title><link rel="alternate" type="text/html" href="${esc(`${siteUrl}/newsroom/${i.slug}`)}"/><updated>${esc(stamp(when))}</updated><author><name>Providia</name></author><summary>${esc(i.summary)}</summary></entry>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><id>${esc(`${siteUrl}/newsroom/feed.xml`)}</id><title>Providia Newsroom</title><subtitle>Newly verified opportunities, recorded changes and closing deadlines, each linked to its official source.</subtitle><link rel="self" type="application/atom+xml" href="${esc(`${siteUrl}/newsroom/feed.xml`)}"/><link rel="alternate" type="text/html" href="${esc(`${siteUrl}/newsroom`)}"/><updated>${esc(updated)}</updated>${entries}</feed>`;
}
