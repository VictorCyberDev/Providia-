import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ArticleView } from "@/components/article/ArticleView";
import { RuntimeOpportunityArticle } from "@/components/article/RuntimeOpportunityArticle";
import { OpportunityProvenance } from "@/components/provenance/OpportunityProvenance";
import { JsonLd } from "@/components/web/JsonLd";
import { getOpportunities, type Opportunity } from "@/data";
import { getRuntimeOpportunityArchive, getRuntimeOpportunities, isIndexableOpportunityArchive } from "@/data/runtime";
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

function relatedFor(opportunity: Opportunity, opportunities: Opportunity[], today: string) {
  const programme = programmeSlugOf(opportunity);
  const kind = kindOfOpportunity(opportunity);
  return currentProgrammeOpportunities(opportunities, today)
    .filter((candidate) => programmeSlugOf(candidate) !== programme && candidate.trust === "verified" && candidate.deadline >= today)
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
}

function structuredData(opportunity: Opportunity) {
  const canonicalPath = programmeCanonicalPath(opportunity);
  const url = `${SITE_URL}${canonicalPath}`;
  const taxonomySlug = taxonomyForKind(kindOfOpportunity(opportunity));
  const taxonomy = taxonomyBySlug(taxonomySlug);
  const title = opportunity.shortTitle || opportunity.title;
  return {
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
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: taxonomy?.title ?? "Opportunities", item: `${SITE_URL}/${taxonomySlug}` },
          { "@type": "ListItem", position: 3, name: title, item: url },
        ],
      },
    ],
  };
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { programme } = await params;
  const canonicalProgramme = programmeSlugForRequest(programme);
  const opportunity = await resolveRuntimeProgramme(canonicalProgramme);
  if (opportunity) return opportunityMetadata(opportunity, programmeCanonicalPath(opportunity));

  const archive = await getRuntimeOpportunityArchive(canonicalProgramme);
  if (!archive) return { title: "Opportunity not found", robots: { index: false, follow: true } };
  const base = opportunityMetadata(archive, programmeCanonicalPath(archive));
  const title = `Closed cycle: ${archive.shortTitle || archive.title} — archive`;
  const description = `The ${archive.shortTitle || archive.title} cycle closed on ${archive.deadline}. This historical record is retained for reference; check the provider for any later cycle.`;
  return {
    ...base,
    title,
    description,
    robots: isIndexableOpportunityArchive(archive) ? { index: true, follow: true } : { index: false, follow: true },
  };
}

/** One evergreen URL per programme; high-value closed cycles remain useful historical archives. */
export default async function ProgrammePage({ params }: Params) {
  const { programme } = await params;
  const canonicalProgramme = programmeSlugForRequest(programme);
  if (canonicalProgramme !== programme) permanentRedirect(`/opportunities/${canonicalProgramme}`);

  const runtimeOpportunities = await getRuntimeOpportunities();
  const today = new Date().toISOString().slice(0, 10);
  const opportunity = resolveProgramme(canonicalProgramme, runtimeOpportunities);

  if (!opportunity || programmeSlugOf(opportunity) !== canonicalProgramme) {
    const archive = await getRuntimeOpportunityArchive(canonicalProgramme);
    if (!archive) notFound();
    const related = relatedFor(archive, runtimeOpportunities, today);
    return (
      <>
        <JsonLd data={structuredData(archive)} />
        <RuntimeOpportunityArticle opportunity={archive} related={related} archived />
        <OpportunityProvenance opportunity={archive} />
      </>
    );
  }

  const related = relatedFor(opportunity, runtimeOpportunities, today);
  const editorial = resolveProgramme(canonicalProgramme, getOpportunities());

  return (
    <>
      <JsonLd data={structuredData(opportunity)} />
      {editorial?.slug === opportunity.slug
        ? <ArticleView slug={opportunity.slug} mode="public" opportunity={opportunity} related={related} />
        : <RuntimeOpportunityArticle opportunity={opportunity} related={related} />}
      <OpportunityProvenance opportunity={opportunity} />
    </>
  );
}
