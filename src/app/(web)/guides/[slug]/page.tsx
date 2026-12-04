import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { GuideConversion } from "@/components/web/GuideConversion";
import { notFound } from "next/navigation";
import { GUIDES, guideBySlug } from "@/content/guides";
import { topicBySlug } from "@/components/web/topics";
import { JsonLd } from "@/components/web/JsonLd";
import { PublicCard } from "@/components/web/HubList";
import { getOpportunities, toCardOpportunity } from "@/data";
import { programmeCanonicalPath, programmeSlugOf } from "@/lib/search/taxonomy";
import { currentUtcDay, isOpenCatalogueCycle } from "@/lib/search/open-inventory";
import { SITE_URL } from "@/lib/config";
import { guideMetadata } from "@/lib/seo";

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = guideBySlug((await params).slug);
  if (!g) return { title: "Guide" };
  return guideMetadata(g);
}

const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const g = guideBySlug((await params).slug);
  if (!g) notFound();
  const topics = g.topics.map(topicBySlug).filter((t): t is NonNullable<typeof t> => Boolean(t));
  // A few live listings from the guide's first topic, so readers can act straight away.
  const first = topics[0];
  const asOf = currentUtcDay();
  const opportunities = getOpportunities();
  const current = opportunities.filter((o) => isOpenCatalogueCycle(o, asOf));
  const programmeLinks = new Map(opportunities.filter((o) => o.trust !== "warning").map((o) => [programmeSlugOf(o), programmeCanonicalPath(o)]));
  // Intent-specific 2027 guides must never attach a random programme simply because it shares a broad topic.
  const live = g.featuredOpportunitySlugs
    ? current.filter((o) => g.featuredOpportunitySlugs?.includes(o.slug) && Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${o.lastVerified}T00:00:00Z`) <= 21 * 86400000).slice(0, 4)
    : first ? current.filter((opportunity) => first.filter(opportunity, asOf)).sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 4) : [];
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
        {g.statusText && <p className="w-fit rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-semibold text-ink-2">{g.statusText}</p>}
        <p className="text-[14px] text-ink-3">
          Providia Editorial · Updated {fmt(g.updated)} · {g.readMinutes} min read
        </p>
      </header>

      {g.facts && (
        <dl className="mb-7 grid gap-3 sm:grid-cols-3">
          {g.facts.map((fact) => (
            <div key={fact.label} className="rounded-lg bg-surface p-4 shadow-1">
              <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">{fact.label}</dt>
              <dd className="mt-1 text-[15px] font-semibold leading-[21px] text-ink">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {g.publicAction && (
        <Link href={g.publicAction.href} className="mb-8 inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-4 text-sm font-semibold text-accent-soft-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">
          {g.publicAction.label}
        </Link>
      )}
      {g.primaryAction && <div className="mb-8"><GuideConversion slug={g.slug} placement="intro" label={g.primaryAction} /></div>}

      <div className="flex flex-col gap-8 text-[17px] leading-[27px] text-ink-2">
        {g.sections.map((s, index) => (
          <Fragment key={s.heading}>
          <section className="flex flex-col gap-3">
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
            {s.programmeExamples && (
              <ul className="space-y-3">
                {s.programmeExamples.map((example) => {
                  const href = programmeLinks.get(example.slug);
                  return (
                    <li key={example.slug} className="rounded-lg border border-line bg-surface p-4">
                      {href ? <Link href={href} className="font-semibold text-accent-soft-ink underline underline-offset-4">{example.label}</Link> : <span className="font-semibold text-ink">{example.label}</span>}
                      <p className="mt-1">{example.decision}</p>
                    </li>
                  );
                })}
              </ul>
            )}
            {s.table && (
              <div className="overflow-x-auto rounded-lg border border-line bg-surface">
                <table className="w-full min-w-[460px] border-collapse text-left text-[14px] leading-[21px]">
                  <thead className="bg-surface-2">
                    <tr>{s.table.headers.map((header) => <th key={header} scope="col" className="border-b border-line px-3 py-3 font-semibold text-ink">{header}</th>)}</tr>
                  </thead>
                  <tbody>{s.table.rows.map((cells, row) => (
                    <tr key={row} className="border-b border-line last:border-b-0">{cells.map((cell, i) => <td key={i} className="px-3 py-3 align-top">{cell}</td>)}</tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
          {g.primaryAction && index === Math.floor((g.sections.length - 1) / 2) && (
            <GuideConversion slug={g.slug} placement="mid" />
          )}
          </Fragment>
        ))}

        {live.length > 0 && first && (
          <section className="flex flex-col gap-3">
            <h2 className="text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink">{g.featuredOpportunitySlugs ? "Related recently checked opportunities" : `Open now: ${first.title.toLowerCase()}`}</h2>
            <div className="grid gap-3">
              {live.map((o) => (
                <PublicCard key={o.id} o={toCardOpportunity(o)} />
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

        {g.sources && (
          <section className="flex flex-col gap-3 border-t border-line pt-6">
            <h2 className="text-[23px] font-[700] leading-[30px] text-ink">Official sources and verification</h2>
            <p className="text-[15px] leading-[23px]">Reviewed {fmt(g.updated)} using the primary sources below. Confirm current requirements with the relevant university or scholarship provider before submission.</p>
            <ul className="list-disc space-y-2 pl-5 text-[15px]">
              {g.sources.map((s) => (
                <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">{s.label}</a></li>
              ))}
            </ul>
          </section>
        )}
        {g.primaryAction && <GuideConversion slug={g.slug} placement="end" />}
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
