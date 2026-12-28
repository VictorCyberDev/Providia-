import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ArticleView } from "@/components/article/ArticleView";
import { RuntimeOpportunityArticle } from "@/components/article/RuntimeOpportunityArticle";
import { OpportunityProvenance } from "@/components/provenance/OpportunityProvenance";
import { JsonLd } from "@/components/web/JsonLd";
import { getOpportunities, type Opportunity } from "@/data";
import { getRuntimeOpportunities } from "@/data/runtime";
import { SITE_URL } from "@/lib/config";
import { opportunityMetadata } from "@/lib/seo";
import {
  currentProgrammeOpportunities,
  kindOfOpportunity,
  programmeCanonicalPath,
  programmeCycles,
  programmeSlugForRequest,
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
  return resolveProgramme(programmeSlugForRequest(programme), await getRuntimeOpportunities());
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { programme } = await params;
  const opportunity = await resolveRuntimeProgramme(programme);
  if (!opportunity) return { title: "Opportunity not found", robots: { index: false, follow: true } };
  return opportunityMetadata(opportunity, programmeCanonicalPath(opportunity));
}

/** Evergreen programme page. Runtime collector cycles publish here without a rebuild. */
export default async function ProgrammePage({ params }: Params) {
  const { programme } = await params;
  const canonicalProgramme = programmeSlugForRequest(programme);
  if (canonicalProgramme !== programme) permanentRedirect(`/opportunities/${canonicalProgramme}`);

  const runtimeOpportunities = await getRuntimeOpportunities();
  const opportunity = resolveProgramme(canonicalProgramme, runtimeOpportunities);
  if (!opportunity || programmeSlugOf(opportunity) !== canonicalProgramme) notFound();

  const today = new Date().toISOString().slice(0, 10);
  const kind = kindOfOpportunity(opportunity);
  const taxonomySlug = taxonomyForKind(kind);
  const taxonomy = taxonomyBySlug(taxonomySlug);
  const related = currentProgrammeOpportunities(runtimeOpportunities, today)
    .filter((candidate) =>
      programmeSlugOf(candidate) !== canonicalProgramme &&
      candidate.trust === "verified" &&
      candidate.deadline >= today,
    )
    .map((candidate) => {
      const sameKind = kindOfOpportunity(candidate) === kind;
      const sameCountry = candidate.country !== "XX" && candidate.country === opportunity.country;
      const sharedFields = candidate.fields.filter((field) => field !== "any" && opportunity.fields.includes(field)).length;
      const sharedLevels = candidate.levels.filter((level) => opportunity.levels.includes(level)).length;
      const score = Number(sameKind) * 5 + Number(sameCountry) * 3 + sharedFields * 2 + sharedLevels;
      return { candidate, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.candidate.deadline.localeCompare(b.candidate.deadline))
    .slice(0, 4)
    .map((item) => item.candidate);

  const editorial = resolveProgramme(canonicalProgramme, getOpportunities());
  const canonicalPath = programmeCanonicalPath(opportunity);
  const url = `${SITE_URL}${canonicalPath}`;
  const title = opportunity.shortTitle || opportunity.title;
  const breadcrumb = [
    { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
    { "@type": "ListItem", position: 2, name: taxonomy?.title ?? "Opportunities", item: `${SITE_URL}/${taxonomySlug}` },
    { "@type": "ListItem", position: 3, name: title, item: url },
  ];

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Article",
              headline: title,
              description: opportunity.article?.dek || opportunity.summary,
              dateModified: opportunity.lastVerified,
              mainEntityOfPage: { "@type": "WebPage", "@id": url },
              about: {
                "@type": "Thing",
                name: title,
                url: opportunity.officialUrl,
                description: opportunity.article?.dek || opportunity.summary,
              },
              publisher: { "@type": "Organization", name: "Providia", url: SITE_URL },
            },
            { "@type": "BreadcrumbList", itemListElement: breadcrumb },
          ],
        }}
      />
      {editorial?.slug === opportunity.slug
        ? <ArticleView slug={opportunity.slug} mode="public" opportunity={opportunity} />
        : <RuntimeOpportunityArticle opportunity={opportunity} related={related} />}
      <OpportunityProvenance opportunity={opportunity} />
    </>
  );
}
