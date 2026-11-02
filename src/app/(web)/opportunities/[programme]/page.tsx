import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleView } from "@/components/article/ArticleView";
import { RuntimeOpportunityView } from "@/components/article/RuntimeOpportunityView";
import { OpportunityProvenance } from "@/components/provenance/OpportunityProvenance";
import { JsonLd } from "@/components/web/JsonLd";
import { getOpportunities } from "@/data";
import { SITE_URL } from "@/lib/config";
import { getLiveOpportunities } from "@/lib/opportunities/live";
import { scholarshipMetadata } from "@/lib/seo";
import {
  kindOfOpportunity,
  programmeCanonicalPath,
  programmeCycles,
  programmeSlugOf,
  selectProgrammeCycle,
  taxonomyBySlug,
  taxonomyForKind,
} from "@/lib/search";

type Params = { params: Promise<{ programme: string }> };

export function generateStaticParams() {
  return [...new Set(getOpportunities().filter((o) => o.trust !== "warning").map(programmeSlugOf))].map((programme) => ({ programme }));
}

async function resolveProgramme(programme: string) {
  return selectProgrammeCycle(programmeCycles(await getLiveOpportunities(), programme));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { programme } = await params;
  const opportunity = await resolveProgramme(programme);
  if (!opportunity) return { title: "Opportunity not found", robots: { index: false, follow: true } };
  return scholarshipMetadata(opportunity, programmeCanonicalPath(opportunity));
}

/** Evergreen programme page. Annual cycle data changes underneath this permanent URL. */
export default async function ProgrammePage({ params }: Params) {
  const { programme } = await params;
  const opportunity = await resolveProgramme(programme);
  if (!opportunity || programmeSlugOf(opportunity) !== programme) notFound();

  const canonicalPath = programmeCanonicalPath(opportunity);
  const url = `${SITE_URL}${canonicalPath}`;
  const taxonomySlug = taxonomyForKind(kindOfOpportunity(opportunity));
  const taxonomy = taxonomyBySlug(taxonomySlug)!;
  const editorial = getOpportunities().some((item) => item.slug === opportunity.slug);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Article",
              headline: opportunity.title,
              description: opportunity.summary,
              dateModified: opportunity.lastVerified,
              mainEntityOfPage: url,
              about: {
                "@type": "MonetaryGrant",
                name: opportunity.shortTitle || opportunity.title,
                url: opportunity.officialUrl,
                ...(opportunity.amountText ? { description: opportunity.amountText } : {}),
              },
              publisher: { "@type": "Organization", name: "Providia", url: SITE_URL },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { name: "Opportunities", item: `${SITE_URL}/opportunities` },
                { name: taxonomy.title, item: `${SITE_URL}/${taxonomy.slug}` },
                { name: opportunity.shortTitle, item: url },
              ]
                .filter((c, i, all) => all.findIndex((x) => x.item === c.item) === i)
                .map((c, i) => ({ "@type": "ListItem", position: i + 1, ...c })),
            },
          ],
        }}
      />
      {editorial ? <ArticleView slug={opportunity.slug} mode="public" /> : <RuntimeOpportunityView opportunity={opportunity} />}
      <OpportunityProvenance opportunity={opportunity} />
    </>
  );
}
