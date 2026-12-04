import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { RuntimeHubList } from "@/components/web/RuntimeHubList";
import { DeadlineCalendar2027 } from "@/components/web/DeadlineCalendar2027";
import { JsonLd } from "@/components/web/JsonLd";
import { TOPICS, cycle, topicBySlug } from "@/components/web/topics";
import { GUIDES } from "@/content/guides";
import { getRuntimeOpportunities } from "@/data/runtime";
import type { Opportunity } from "@/data";
import { currentUtcDay, isOpenCatalogueCycle } from "@/lib/search/open-inventory";
import { SITE_URL } from "@/lib/config";
import { programmeCanonicalPath } from "@/lib/search";

// Metadata and page share one runtime snapshot per request; not a shared or stale data cache.
const getTopicCatalogue = cache(getRuntimeOpportunities);

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return TOPICS.map((t) => ({ topic: t.slug }));
}

function listingsForTopic(slug: string, opportunities: Opportunity[]) {
  const topic = topicBySlug(slug);
  if (!topic) return [];
  const asOf = currentUtcDay();
  return opportunities
    .filter((o) => isOpenCatalogueCycle(o, asOf) && topic.filter(o, asOf))
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
}

export async function generateMetadata({ params }: { params: Promise<{ topic: string }> }): Promise<Metadata> {
  const slug = (await params).topic;
  const t = topicBySlug(slug);
  if (!t) return { title: "Scholarships", robots: { index: false, follow: true } };
  const indexable = slug === "closing-soon" || listingsForTopic(slug, await getTopicCatalogue()).length >= 3;
  return {
    title: slug === "closing-soon" ? "Scholarship Deadlines 2026–2027: Verified Application Calendar" : `${t.title} ${cycle()}`,
    description: slug === "closing-soon" ? "Scholarship deadlines for 2027 entry: compare verified UK, US and Erasmus dates, time zones, eligibility and live closing-soon scholarships." : t.description,
    alternates: { canonical: `/scholarships/for/${t.slug}` },
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
  };
}

/** Topic hub with runtime inventory so validated collector records affect public SEO without a rebuild. */
export default async function TopicHub({ params }: { params: Promise<{ topic: string }> }) {
  const t = topicBySlug((await params).topic);
  if (!t) notFound();
  const listings = listingsForTopic(t.slug, await getTopicCatalogue());
  const url = `${SITE_URL}/scholarships/for/${t.slug}`;
  const related = t.related.map(topicBySlug).filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-6 lg:px-10 lg:pt-12">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Scholarships", item: `${SITE_URL}/scholarships` },
                { "@type": "ListItem", position: 2, name: t.title, item: url },
              ],
            },
            {
              "@type": "ItemList",
              name: `${t.title} ${cycle()}`,
              numberOfItems: listings.length,
              itemListElement: listings.slice(0, 50).map((o, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}${programmeCanonicalPath(o)}`, name: o.title })),
            },
            { "@type": "FAQPage", mainEntity: t.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
          ],
        }}
      />
      <nav aria-label="Breadcrumb" className="mb-3 text-[14px] text-ink-3">
        <Link href="/scholarships" className="hover:text-ink">Scholarships</Link>{" "}/ <span aria-current="page">{t.title}</span>
      </nav>
      <header className="mb-6 flex flex-col gap-2.5">
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">{t.slug === "closing-soon" ? "Scholarship deadlines 2026–2027: what closes next" : `${t.title} ${cycle()}`}</h1>
        <p className="text-[15px] text-ink-3"><span className="tabular">{listings.length}</span> open · every listing shows when it was last checked</p>
        {t.intro.map((p) => <p key={p} className="max-w-[720px] text-[17px] leading-[26px] text-ink-2">{p}</p>)}
      </header>

      {t.slug === "closing-soon" && <DeadlineCalendar2027 />}
      {t.slug === "closing-soon" && (
        <h2 className="mb-4 text-[24px] font-[700] tracking-[-0.02em] text-ink">Live scholarship opportunities closing within 14 days</h2>
      )}
      <RuntimeHubList opportunities={listings} countryLabel={t.title.toLowerCase()} />

      <section aria-labelledby="faq" className="mt-12 max-w-[760px]">
        <h2 id="faq" className="mb-4 text-[24px] font-[700] tracking-[-0.02em]">Questions students ask</h2>
        <div className="flex flex-col divide-y divide-line rounded-lg bg-surface shadow-1">
          {t.faqs.map((f) => (
            <details key={f.q} className="group px-5 py-4">
              <summary className="cursor-pointer list-none text-[16px] font-[620] text-ink marker:hidden">{f.q}</summary>
              <p className="mt-2 text-[15px] leading-[23px] text-ink-2">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="more" className="mt-12 grid gap-8 md:grid-cols-2">
        <div>
          <h2 id="more" className="mb-3 text-[19px] font-[680]">More scholarship lists</h2>
          <ul className="flex flex-col gap-2">
            {related.map((r) => <li key={r.slug}><Link href={`/scholarships/for/${r.slug}`} className="text-[15px] font-medium text-accent-soft-ink underline-offset-[3px] hover:underline">{r.title}</Link></li>)}
          </ul>
        </div>
        <div>
          <h2 className="mb-3 text-[19px] font-[680]">Guides</h2>
          <ul className="flex flex-col gap-2">
            {GUIDES.slice(0, 4).map((g) => <li key={g.slug}><Link href={`/guides/${g.slug}`} className="text-[15px] font-medium text-accent-soft-ink underline-offset-[3px] hover:underline">{g.title}</Link></li>)}
          </ul>
        </div>
      </section>
    </div>
  );
}
