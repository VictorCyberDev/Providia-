import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RuntimeOpportunityArticle } from "@/components/article/RuntimeOpportunityArticle";
import { OpportunityProvenance } from "@/components/provenance/OpportunityProvenance";
import { JsonLd } from "@/components/web/JsonLd";
import { getOpportunities, type Opportunity } from "@/data";
import { getRuntimeOpportunities } from "@/data/runtime";
import { SITE_URL } from "@/lib/config";
import { opportunityMetadata } from "@/lib/seo";
import { opportunitySearchTerms } from "@/lib/opportunity-editorial";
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

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return [...new Set(getOpportunities().filter((o) => o.trust !== "warning").map(programmeSlugOf))].map((programme) => ({ programme }));
}

function resolveProgramme(programme: string, opportunities: Opportunity[]) {
  return selectProgrammeCycle(programmeCycles(opportunities, programme));
}

async function resolveRuntimeProgramme(programme: string) {
  return resolveProgramme(programme, await getRuntimeOpportunities());
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { programme } = await params;
  const opportunity = await resolveRuntimeProgramme(programme);
  if (!opportunity) return { title: "Opportunity not found", robots: { index: false, follow: true } };
  return opportunityMetadata(opportunity, programmeCanonicalPath(opportunity));
}

/** One evergreen, type-aware editorial destination for every live programme and recurring cycle. */
export default async function ProgrammePage({ params }: Params) {
  const { programme } = await params;
  const runtimeOpportunities = await getRuntimeOpportunities();
  const opportunity = resolveProgramme(programme, runtimeOpportunities);
  if (!opportunity || programmeSlugOf(opportunity) !== programme) notFound();

  const today = new Date().toISOString().slice(0, 10);
  const kind = kindOfOpportunity(opportunity);
  const relevance = (candidate: Opportunity) =>
    Number(kindOfOpportunity(candidate) === kind) * 5 +
    Number(candidate.country === opportunity.country) * 2 +
    Number(candidate.fields.some((field) => opportunity.fields.includes(field))) * 3 +
    Number(candidate.levels.some((level) => opportunity.levels.includes(level))) * 2;
  const related = runtimeOpportunities
    .filter((candidate) =>
      candidate.slug !== opportunity.slug &&
      programmeSlugOf(candidate) !== programme &&
      candidate.trust === "verified" &&
      candidate.deadline >= today &&
      kindOfOpportunity(candidate) === kind &&
      relevance(candidate) > 0,
    )
    .sort((a, b) => relevance(b) - relevance(a) || a.deadline.localeCompare(b.deadline))
    .slice(0, 3);

  const canonicalPath = programmeCanonicalPath(opportunity);
  const url = `${SITE_URL}${canonicalPath}`;
  const taxonomySlug = taxonomyForKind(kind);
  const taxonomy = taxonomyBySlug(taxonomySlug)!;
  const searchTerms = opportunitySearchTerms(opportunity);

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
              mainEntityOfPage: { "@type": "WebPage", "@id": url },
              articleSection: taxonomy.title,
              keywords: searchTerms,
              about: { "@type": "Thing", name: opportunity.shortTitle || opportunity.title, description: `${kind} opportunity from ${opportunity.provider}` },
              publisher: { "@type": "Organization", name: "Providia", url: SITE_URL },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { name: "Opportunities", item: `${SITE_URL}/opportunities` },
                { name: taxonomy.title, item: `${SITE_URL}/${taxonomy.slug}` },
                { name: opportunity.shortTitle || opportunity.title, item: url },
              ].map((crumb, index) => ({ "@type": "ListItem", position: index + 1, ...crumb })),
            },
          ],
        }}
      />
      <RuntimeOpportunityArticle opportunity={opportunity} related={related} />
      <OpportunityProvenance opportunity={opportunity} />
    </>
  );
}
