import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CorrectionForm } from "@/components/provenance/CorrectionForm";
import { GraphShell, PageHeader, Section, linkClass } from "@/components/web/graph/ui";
import { DEMO_TODAY } from "@/data";
import { SITE_URL } from "@/lib/config";
import { canonicalPathFor } from "@/lib/discovery/urls";
import { jsonLdFor } from "@/lib/discovery/jsonld";
import { relatedLinks } from "@/lib/discovery/related-links";
import { recencyOf } from "@/lib/recency";
import { listProviders, providerFor, sourceHealthSentence } from "@/lib/sources/providers";
import { loadProviderTrust, providerIndex } from "@/lib/sources/providers-server";
import { formatDay } from "@/lib/sources/public-provenance";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return listProviders(providerIndex()).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const found = providerFor(providerIndex(), slug);
  if (!found) return { title: "Organiser not found", robots: { index: false, follow: true } };
  const { entity, programmes } = found;
  const path = canonicalPathFor("provider", entity.key);
  const name = entity.title.length > 50 ? `${entity.title.slice(0, 47).trimEnd()}...` : entity.title;
  const indexable = entity.indexable && programmes.length >= 2;
  const description = indexable
    ? `${name}: ${programmes.length} verified programmes listed on Providia, with current status and official source links. Listing does not imply endorsement.`
    : `Providia is reviewing official programme information for ${name}. No sufficiently substantial set of verified programmes is currently available for this organiser profile.`;
  return {
    title: `${entity.title} on Providia`,
    description,
    alternates: { canonical: path },
    robots: { index: indexable, follow: true },
    openGraph: { type: "website", title: entity.title, description, url: path },
  };
}

const STATUS_TONE = { open: "bg-success-soft text-accent-soft-ink", upcoming: "bg-info-soft text-info", closed: "bg-surface-2 text-ink-2" } as const;

export default async function ProviderPage({ params }: Params) {
  const { slug } = await params;
  const index = providerIndex();
  const found = providerFor(index, slug);
  if (!found) notFound();
  const { entity, programmes } = found;
  const trust = await loadProviderTrust(entity.key);
  const byPath = new Map(programmes.map((p) => [p.path, p]));
  const programmeLinks = relatedLinks(entity, SITE_URL).find((g) => g.rel === "programme")?.links ?? [];
  const recency = recencyOf(entity.updatedAt ?? undefined, DEMO_TODAY);
  const path = canonicalPathFor("provider", entity.key);

  return (
    <GraphShell crumbs={[{ name: "Organisers", path: "/providers" }, { name: entity.title, path }]} entityLd={jsonLdFor(entity, index)}>
      <PageHeader eyebrow="Organiser" title={entity.title} lede={entity.summary} />

      <Section id="programmes" title="Opportunities from this organiser" intro={programmes.length ? "Programmes with official-source checks currently listed by Providia, with their status and source links." : "No programmes from this organiser have passed Providia’s strict publication checks yet."}>
        {programmeLinks.length ? (
          <ul className="m-0 flex flex-col gap-2 p-0">
            {programmeLinks.map((l) => {
              const p = byPath.get(l.href);
              if (!p) return null;
              return (
                <li key={l.href} className="list-none rounded-lg bg-surface px-4 py-3 shadow-1">
                  <p className="text-[17px] font-[650] leading-6 text-ink">
                    <Link href={l.href} prefetch={false} className={linkClass}>{l.text}</Link>
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-ink-3">
                    <span className={`inline-flex min-h-6 items-center rounded-full px-2.5 text-[13px] font-semibold ${STATUS_TONE[p.status]}`}>{p.statusText}</span>
                    <span>{p.cycleCount} {p.cycleCount === 1 ? "cycle" : "cycles"} listed</span>
                    <span>{p.lastChecked ? `Latest check ${formatDay(p.lastChecked)}` : "Check date not recorded"}</span>
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="max-w-3xl rounded-lg bg-surface px-4 py-4 text-[15px] leading-6 text-ink-2">
            This organiser profile remains available for source review and corrections. It is not included in search until Providia has enough distinct, verified programme information to make the page independently useful.
          </p>
        )}
      </Section>

      <Section id="official-domains" title="Official web domains" intro="Web domains an editor has confirmed belong to this organiser. A page on any other domain is not treated as the organiser's own.">
        {trust.domains.length ? (
          <ul className="m-0 flex flex-wrap gap-2 p-0">
            {trust.domains.map((d) => (
              <li key={d} className="list-none rounded-full bg-surface px-3.5 py-1.5 text-[15px] font-semibold text-ink shadow-1">
                {d}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[16px] leading-[25px] text-ink-2">No domain has been confirmed for this organiser yet. Not confirmed does not mean a page is wrong. Check the official page of each listing.</p>
        )}
      </Section>

      <Section id="source-health" title="Source health and last check">
        <p className="max-w-3xl text-[16px] leading-[25px] text-ink-2">
          <span className="font-semibold text-ink">{recency.label}.</span> {sourceHealthSentence(trust.sources)}
        </p>
        {trust.sources?.lastChecked ? <p className="text-[14px] text-ink-3">Latest source check recorded {formatDay(trust.sources.lastChecked)}.</p> : null}
      </Section>

      <Section id="correction" title="Report a correction" intro="You can tell us when something on a listing is wrong or out of date. It goes to an editor for review. It is never applied automatically.">
        {trust.correctionForm ? (
          <CorrectionForm providerSlug={entity.key} providerName={entity.title} cycles={trust.cycles} />
        ) : (
          <p className="max-w-3xl text-[16px] leading-[25px] text-ink-2">
            The correction form is not available for this organiser right now. Please use the <Link href="/contact" prefetch={false} className={linkClass}>contact page</Link> and name the listing and the official page that shows the right detail.
          </p>
        )}
      </Section>

      <p className="mt-10 max-w-3xl text-[14px] leading-[21px] text-ink-3">
        Providia lists opportunities for information. This page does not mean {entity.title} partners with, endorses or has been accredited by Providia, and it is not an official page of the organiser.
      </p>
    </GraphShell>
  );
}
