import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GUIDES, guideBySlug } from "@/content/guides";
import { topicBySlug } from "@/components/web/topics";
import { JsonLd } from "@/components/web/JsonLd";
import { PublicCard } from "@/components/web/HubList";
import { getOpportunities } from "@/data";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { SITE_URL } from "@/lib/config";

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = guideBySlug((await params).slug);
  if (!g) return { title: "Guide" };
  return { title: g.title, description: g.description, alternates: { canonical: `/guides/${g.slug}` }, openGraph: { type: "article", title: g.title, description: g.description } };
}

const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const g = guideBySlug((await params).slug);
  if (!g) notFound();
  const topics = g.topics.map(topicBySlug).filter((t): t is NonNullable<typeof t> => Boolean(t));
  // A few live listings from the guide's first topic, so readers can act straight away.
  const first = topics[0];
  const live = first ? getOpportunities().filter((o) => o.trust !== "warning" && daysLeft(o.deadline) >= 0 && first.filter(o)).sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 4) : [];
  const url = `${SITE_URL}/guides/${g.slug}`;

  return (
    <article className="mx-auto max-w-[760px] px-5 pb-16 pt-6 lg:pt-14">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "Article", headline: g.title, description: g.description, dateModified: g.updated, datePublished: g.updated, mainEntityOfPage: url, author: { "@type": "Organization", name: "Providia", url: SITE_URL }, publisher: { "@type": "Organization", name: "Providia", url: SITE_URL } },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Guides", item: `${SITE_URL}/guides` },
                { "@type": "ListItem", position: 2, name: g.title, item: url },
              ],
            },
            ...(g.faqs.length ? [{ "@type": "FAQPage", mainEntity: g.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }] : []),
          ],
        }}
      />
      <nav aria-label="Breadcrumb" className="mb-3 text-[14px] text-ink-3">
        <Link href="/guides" className="hover:text-ink">
          Guides
        </Link>
      </nav>
      <header className="mb-8 flex flex-col gap-3">
        <h1 className="text-[32px] font-[740] leading-[38px] tracking-[-0.03em] lg:text-[44px] lg:leading-[50px]">{g.title}</h1>
        <p className="text-[18px] leading-[27px] text-ink-2">{g.description}</p>
        <p className="text-[14px] text-ink-3">
          Providia Editorial · Updated {fmt(g.updated)} · {g.readMinutes} min read
        </p>
      </header>

      <div className="flex flex-col gap-8 text-[17px] leading-[27px] text-ink-2">
        {g.sections.map((s) => (
          <section key={s.heading} className="flex flex-col gap-3">
            <h2 className="text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink">{s.heading}</h2>
            {s.paras?.map((p) => <p key={p}>{p}</p>)}
            {s.list && (
              <ul className="list-disc space-y-1.5 pl-6">
                {s.list.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
            {s.steps && (
              <ol className="list-decimal space-y-1.5 pl-6">
                {s.steps.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ol>
            )}
          </section>
        ))}

        {live.length > 0 && first && (
          <section className="flex flex-col gap-3">
            <h2 className="text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink">Open now: {first.title.toLowerCase()}</h2>
            <div className="grid gap-3">
              {live.map((o) => (
                <PublicCard key={o.id} o={o} />
              ))}
            </div>
            <Link href={`/scholarships/for/${first.slug}`} className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">
              See all {first.title.toLowerCase()}
            </Link>
          </section>
        )}

        {g.faqs.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink">Questions</h2>
            {g.faqs.map((f) => (
              <div key={f.q}>
                <h3 className="text-[17px] font-[650] text-ink">{f.q}</h3>
                <p className="mt-1">{f.a}</p>
              </div>
            ))}
          </section>
        )}

        <section className="flex flex-col gap-2 border-t border-line pt-6">
          <h2 className="text-[19px] font-[680] text-ink">Scholarship lists</h2>
          <ul className="flex flex-wrap gap-2">
            {topics.map((t) => (
              <li key={t.slug}>
                <Link href={`/scholarships/for/${t.slug}`} className="inline-flex min-h-9 items-center rounded-full bg-surface px-3.5 text-[14px] font-medium text-ink-2 shadow-1 hover:text-ink">
                  {t.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </article>
  );
}
