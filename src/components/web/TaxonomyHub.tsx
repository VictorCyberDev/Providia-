import type { Metadata } from "next";
import Link from "next/link";
import { RuntimeHubList } from "@/components/web/RuntimeHubList";
import { JsonLd } from "@/components/web/JsonLd";
import { getRuntimeOpportunities } from "@/data/runtime";
import { SITE_URL } from "@/lib/config";
import { localizedAlternates } from "@/content/localized-hubs";
import {
  SEARCH_TAXONOMIES,
  opportunitiesForTaxonomy,
  programmeCanonicalPath,
  taxonomyBySlug,
  taxonomyIndexable,
  type SearchTaxonomySlug,
} from "@/lib/search";

export async function taxonomyMetadata(slug: SearchTaxonomySlug): Promise<Metadata> {
  const taxonomy = taxonomyBySlug(slug)!;
  const indexable = taxonomyIndexable(await getRuntimeOpportunities(), slug);
  return {
    title: taxonomy.title,
    description: taxonomy.description,
    alternates: { canonical: `${SITE_URL}/${slug}`, languages: localizedAlternates(slug, SITE_URL) },
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
  };
}

export async function TaxonomyHub({ taxonomy: slug }: { taxonomy: SearchTaxonomySlug }) {
  const taxonomy = taxonomyBySlug(slug)!;
  const allOpportunities = await getRuntimeOpportunities();
  const opportunities = opportunitiesForTaxonomy(allOpportunities, slug);
  const siblingTaxonomies = SEARCH_TAXONOMIES.filter((item) => item.slug !== slug && item.slug !== "scholarships");
  const url = `${SITE_URL}/${slug}`;

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-6 lg:px-10 lg:pt-12">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Opportunities", item: `${SITE_URL}/opportunities` },
                { "@type": "ListItem", position: 2, name: taxonomy.title, item: url },
              ],
            },
            {
              "@type": "ItemList",
              name: taxonomy.title,
              numberOfItems: opportunities.length,
              itemListElement: opportunities.slice(0, 50).map((opportunity, index) => ({
                "@type": "ListItem",
                position: index + 1,
                url: `${SITE_URL}${programmeCanonicalPath(opportunity)}`,
                name: opportunity.title,
              })),
            },
          ],
        }}
      />

      <header className="mb-8 flex flex-col gap-2.5">
        <nav aria-label="Breadcrumb" className="text-[14px] text-ink-3">
          <Link href="/opportunities" className="hover:text-ink">Opportunities</Link>
          {slug !== "opportunities" && <> / <span aria-current="page">{taxonomy.title}</span></>}
        </nav>
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">{taxonomy.title}</h1>
        <p className="max-w-[760px] text-[17px] leading-[26px] text-ink-2">{taxonomy.description}</p>
        <p className="text-[14px] text-ink-3"><span className="tabular">{opportunities.length}</span> open programmes · one evergreen page per programme</p>
      </header>

      <RuntimeHubList opportunities={opportunities} countryLabel={taxonomy.title.toLowerCase()} />

      <nav aria-label="Opportunity types" className="mt-10 border-t border-line pt-6">
        <ul className="flex flex-wrap gap-2.5">
          <li><Link href="/scholarships" className="inline-flex min-h-10 items-center rounded-full bg-surface px-4 text-[14px] font-semibold text-ink-2 shadow-1 hover:text-ink">Scholarships</Link></li>
          {siblingTaxonomies.map((item) => (
            <li key={item.slug}>
              <Link href={`/${item.slug}`} className="inline-flex min-h-10 items-center rounded-full bg-surface px-4 text-[14px] font-semibold text-ink-2 shadow-1 hover:text-ink">{item.title}</Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
