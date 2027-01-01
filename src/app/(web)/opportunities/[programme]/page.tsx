import type { Metadata } from "next";
import Link from "next/link";
import { TKA_2027_HOLD } from "@/data/opportunity-source-holds";
import { notFound } from "next/navigation";
import { ArticleView } from "@/components/article/ArticleView";
import { RuntimeOpportunityArticle } from "@/components/article/RuntimeOpportunityArticle";
import { OpportunityProvenance } from "@/components/provenance/OpportunityProvenance";
import { JsonLd } from "@/components/web/JsonLd";
import { getOpportunities, type Opportunity } from "@/data";
import { getRuntimeOpportunities } from "@/data/runtime";
import { SITE_URL } from "@/lib/config";
import { scholarshipIntentMetadata, scholarshipMetadata } from "@/lib/seo";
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
  if (programme === TKA_2027_HOLD.slug) {
    return { title: TKA_2027_HOLD.title, description: TKA_2027_HOLD.description, alternates: { canonical: `/opportunities/${programme}` } };
  }
  const opportunity = await resolveRuntimeProgramme(programme);
  if (!opportunity) return { title: "Opportunity not found", robots: { index: false, follow: true } };
  const canonical = programmeCanonicalPath(opportunity);
  return opportunity.article?.authorship === "automated"
    ? scholarshipIntentMetadata(opportunity, canonical)
    : scholarshipMetadata(opportunity, canonical);
}

/** Evergreen programme page. Runtime collector cycles publish here without a rebuild. */
export default async function ProgrammePage({ params }: Params) {
  const { programme } = await params;
  if (programme === TKA_2027_HOLD.slug) {
    return (
      <article className="mx-auto max-w-[800px] px-5 py-12 sm:px-8">
        <p className="text-[14px] font-semibold text-ink-2">Provider reports applications closed</p>
        <h1 className="my-4 text-3xl font-bold tracking-tight sm:text-4xl">{TKA_2027_HOLD.title}</h1>
        <p className="text-[17px] leading-7 text-ink-2">{TKA_2027_HOLD.description}</p>
        <p className="mt-2 text-[14px] text-ink-3">Official source reviewed <time dateTime={TKA_2027_HOLD.checkedOn}>3 December 2026</time>.</p>
        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1">
          <a href={TKA_2027_HOLD.source} className="inline-flex min-h-11 items-center font-semibold text-accent-soft-ink underline underline-offset-4">Check official status</a>
          <Link href="/scholarships/nigeria" className="inline-flex min-h-11 items-center font-semibold text-accent-soft-ink underline underline-offset-4">See other scholarships for Nigerian students</Link>
        </div>
      </article>
    );
  }
  const runtimeOpportunities = await getRuntimeOpportunities();
  const opportunity = resolveProgramme(programme, runtimeOpportunities);
  if (!opportunity || programmeSlugOf(opportunity) !== programme) notFound();

  const today = new Date().toISOString().slice(0, 10);
  const relevance = (candidate: Opportunity) =>
    Number(candidate.country === opportunity.country) * 2 +
    Number(candidate.fields.some((field) => opportunity.fields.includes(field))) * 3;
  const related = runtimeOpportunities
    .filter((candidate) =>
      candidate.slug !== opportunity.slug &&
      programmeSlugOf(candidate) !== programme &&
      candidate.trust === "verified" &&
      candidate.deadline >= today &&
      candidate.type === "scholarship" &&
      relevance(candidate) > 0,
    )
    .sort((a, b) => relevance(b) - relevance(a) || a.deadline.localeCompare(b.deadline))
    .slice(0, 3);

  const editorial = resolveProgramme(programme, getOpportunities());
  const canonicalPath = programmeCanonicalPath(opportunity);
  const url = `${SITE_URL}${canonicalPath}`;
  const taxonomySlug = taxonomyForKind(kindOfOpportunity(opportunity));
  const taxonomy = taxonomyBySlug(taxonomySlug)!;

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
      {editorial?.slug === opportunity.slug ? <ArticleView slug={opportunity.slug} mode="public" /> : <RuntimeOpportunityArticle opportunity={opportunity} related={related} />}
      <OpportunityProvenance opportunity={opportunity} />
    </>
  );
}
