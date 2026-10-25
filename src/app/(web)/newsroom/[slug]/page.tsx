import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/web/JsonLd";
import { displayDate } from "@/domain/authority/facts";
import { FRANCHISE_INFO, type Franchise } from "@/domain/today/types";
import { SITE_URL } from "@/lib/config";
import { getItem } from "@/lib/today/public";
import { Blocks } from "../_components/Blocks";

export const revalidate = 900;
type Params = { params: Promise<{ slug: string }> };
const SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const v = SLUG.test(slug) ? await getItem(slug) : null;
  if (!v) return { title: "Not found", robots: { index: false, follow: true } };
  return { title: v.title.slice(0, 70), description: v.summary.slice(0, 160), alternates: { canonical: `/newsroom/${slug}` } };
}

export default async function NewsroomItem({ params }: Params) {
  const { slug } = await params;
  if (!SLUG.test(slug)) notFound();
  const v = await getItem(slug);
  if (!v) notFound();
  const url = `${SITE_URL}/newsroom/${slug}`;
  return (
    <article className="mx-auto max-w-[760px] px-5 pb-16 pt-6 lg:pt-14">
      {/* Article only states what the page shows: its headline, description and the date a fact on it was recorded (omitted when none was). */}
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Article",
          headline: v.title.slice(0, 110),
          description: v.summary,
          mainEntityOfPage: url,
          ...(v.updatedOn ? { dateModified: v.updatedOn } : {}),
          ...(v.origin === "published" && v.editionDate ? { datePublished: v.editionDate } : {}),
          author: { "@type": "Organization", name: "Providia", url: SITE_URL },
          publisher: { "@type": "Organization", name: "Providia", url: SITE_URL },
          ...(v.officialSources.length ? { citation: v.officialSources.slice(0, 10) } : {}),
        }}
      />
      <nav aria-label="Breadcrumb" className="mb-3 text-[14px] text-ink-3"><Link href="/newsroom" className="hover:text-ink">Newsroom</Link></nav>
      <header className="mb-8 flex flex-col gap-3">
        <p className="text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">{FRANCHISE_INFO[v.franchise as Franchise]?.title ?? v.franchise}</p>
        <h1 className="text-[30px] font-[740] leading-[36px] tracking-[-0.03em] lg:text-[40px] lg:leading-[46px]">{v.title}</h1>
        <p className="text-[18px] leading-[27px] text-ink-2">{v.summary}</p>
        <p className="text-[14px] text-ink-3">
          Providia Newsroom · {v.updatedOn ? `Facts last recorded ${displayDate(v.updatedOn)}` : "No fact date recorded"}
          {v.origin === "live" ? " · compiled from Providia's verified data when you opened this page" : ""}
        </p>
        {v.needsUpdate && <p role="note" className="rounded-lg bg-surface p-3 text-[14px] text-ink-2 shadow-1">A fact on this page changed after it was written. Open the listing for the current details.</p>}
      </header>
      <Blocks blocks={v.blocks} />
      {v.officialSources.length > 0 && (
        <section aria-labelledby="src-h" className="mt-8 flex flex-col gap-2">
          <h2 id="src-h" className="text-[22px] font-bold leading-[28px] tracking-[-0.02em]">Official sources</h2>
          <ul className="flex flex-col gap-1 text-[14px] leading-[20px]">
            {v.officialSources.slice(0, 20).map((u) => <li key={u}><a href={u} rel="noopener noreferrer" className="break-all text-accent-soft-ink underline underline-offset-2">{u}</a></li>)}
          </ul>
        </section>
      )}
    </article>
  );
}
