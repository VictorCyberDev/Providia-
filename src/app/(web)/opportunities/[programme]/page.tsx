import type { Metadata } from "next";
import Link from "next/link";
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
  return [...new Set(getOpportunities().filter((o) => o.trust === "verified").map(programmeSlugOf))].map((programme) => ({ programme }));
}

function resolveProgramme(programme: string, opportunities: Opportunity[]) {
  return selectProgrammeCycle(programmeCycles(opportunities, programme));
}

async function resolveRuntimeProgramme(programme: string) {
  const canonicalProgramme = programmeSlugForRequest(programme);
  const candidate = resolveProgramme(canonicalProgramme, await getRuntimeOpportunities());
  const today = new Date().toISOString().slice(0, 10);
  if (!candidate || candidate.deadline < today) {
    const archive = await getRuntimeOpportunityArchive(canonicalProgramme);
    if (archive) return archive;
  }
  return candidate;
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
  if (opportunity) {
    const base = opportunityMetadata(opportunity, programmeCanonicalPath(opportunity));
    if (isIndexableOpportunityArchive(opportunity)) {
      return {
        ...base,
        title: `Closed cycle: ${opportunity.shortTitle || opportunity.title} — archive | Providia`,
        description: `The ${opportunity.shortTitle || opportunity.title} cycle closed on ${opportunity.deadline}. This historical record is retained for reference; check the provider for any later cycle.`,
        robots: { index: true, follow: true },
      };
    }
    if (opportunity.trust !== "verified" || opportunity.deadline < new Date().toISOString().slice(0, 10)) {
      return {
        ...base,
        title: `${opportunity.shortTitle || opportunity.title} — closed or verification pending | Providia`,
        description: "This opportunity is not currently presented as a verified active cycle. Check the provider's official information for a current announcement.",
        robots: { index: false, follow: true },
      };
    }
    return base;
  }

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
  const candidate = resolveProgramme(canonicalProgramme, runtimeOpportunities);
  const archive = !candidate || candidate.deadline < today
    ? await getRuntimeOpportunityArchive(canonicalProgramme)
    : undefined;
  const opportunity = archive ?? candidate;

  if (!opportunity || programmeSlugOf(opportunity) !== canonicalProgramme) notFound();

  if (isIndexableOpportunityArchive(opportunity)) {
    const related = relatedFor(opportunity, runtimeOpportunities, today);
    return (
      <>
        <JsonLd data={structuredData(opportunity)} />
        <RuntimeOpportunityArticle opportunity={opportunity} related={related} archived />
        <OpportunityProvenance opportunity={opportunity} />
      </>
    );
  }

  if (opportunity.trust !== "verified") {
    return (
      <main className="mx-auto max-w-[850px] px-5 pb-16 pt-10 lg:pt-16">
        <nav aria-label="Breadcrumb" className="text-[14px] text-ink-3">
          <Link href="/opportunities" className="hover:text-ink">Opportunities</Link>
          <span aria-hidden="true"> / </span>
          <span>{opportunity.shortTitle || opportunity.title}</span>
        </nav>
        <section className="mt-8 rounded-xl border border-line bg-surface p-6 shadow-1">
          <p className="text-[12px] font-bold uppercase tracking-[0.1em] text-ink-3">Verification pending</p>
          <h1 className="mt-3 text-[30px] font-bold tracking-[-0.03em]">We are rechecking this opportunity</h1>
          <p className="mt-3 text-[16px] leading-7 text-ink-2">
            Providia has not recently confirmed this listing against the provider&apos;s official information. Do not rely on its previous deadline, funding or eligibility details as current.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {opportunity.officialUrl?.startsWith("https://") && (
              <a href={opportunity.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-md bg-accent px-5 text-[14px] font-semibold text-white">
                Open the last recorded source
              </a>
            )}
            <Link href="/opportunities" className="inline-flex min-h-11 items-center rounded-md border border-line px-5 text-[14px] font-semibold text-ink">
              Browse verified opportunities
            </Link>
          </div>
        </section>
      </main>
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
