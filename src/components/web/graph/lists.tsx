import Link from "next/link";
import { SITE_URL } from "@/lib/config";

/** Index-page pieces: pager, card and the CollectionPage JSON-LD. Server components, plain links. */

/** Previous/next links for an index. Plain links with rel=prev/next; each page is its own canonical URL. */
export function Pager({ base, page, pages, label }: { base: string; page: number; pages: number; label: string }) {
  if (pages <= 1) return null;
  const href = (p: number) => (p <= 1 ? base : `${base}?page=${p}`);
  const btn = "inline-flex min-h-12 items-center justify-center rounded-[14px] border border-line bg-surface px-5 text-[16px] font-semibold text-ink hover:bg-surface-2";
  return (
    <nav aria-label={label} className="mt-8 flex items-center justify-between gap-3">
      {page > 1 ? <Link rel="prev" href={href(page - 1)} prefetch={false} className={btn}>Previous</Link> : <span />}
      <span className="text-[14px] text-ink-3">Page {page} of {pages}</span>
      {page < pages ? <Link rel="next" href={href(page + 1)} prefetch={false} className={btn}>Next</Link> : <span />}
    </nav>
  );
}

/** An index card: one linked title, a short summary and a fact line. The whole card is one link target. */
export function Card({ href, title, summary, facts, eyebrow }: { href: string; title: string; summary: string; facts: string; eyebrow?: string }) {
  return (
    <li className="list-none">
      <article className="relative flex h-full flex-col gap-2 rounded-lg bg-surface p-5 shadow-1 ring-1 ring-transparent focus-within:ring-accent hover:ring-line">
        {eyebrow && <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">{eyebrow}</p>}
        <h3 className="text-[18px] font-[680] leading-[1.25] tracking-[-0.015em] text-ink">
          <Link href={href} prefetch={false} className="outline-offset-4 after:absolute after:inset-0 hover:underline">{title}</Link>
        </h3>
        <p className="line-clamp-3 text-[15px] leading-[22px] text-ink-2">{summary}</p>
        <p className="mt-auto pt-1 text-[13px] text-ink-3">{facts}</p>
      </article>
    </li>
  );
}

/** CollectionPage + ItemList for an index page. Lists exactly the items rendered on this page. */
export function collectionLd(name: string, path: string, items: Array<{ name: string; path: string }>, total: number, startPosition: number) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    url: `${SITE_URL}${path}`,
    isPartOf: { "@type": "WebSite", name: "Providia", url: SITE_URL },
    mainEntity: { "@type": "ItemList", numberOfItems: total, itemListElement: items.map((x, i) => ({ "@type": "ListItem", position: startPosition + i, url: `${SITE_URL}${x.path}`, name: x.name })) },
  };
}
