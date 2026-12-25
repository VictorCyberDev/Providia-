import type { Metadata } from "next";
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
  const opportunity = await resolveRuntimeProgramme(programme);
  if (!opportunity) return { title: "Opportunity not found", robots: { index: false, follow: true } };
  const canonical = programmeCanonicalPath(opportunity);
  try {
    return opportunity.article?.authorship === "automated"
      ? scholarshipIntentMetadata(opportunity, canonical)
      : scholarshipMetadata(opportunity, canonical);
  } catch {
    // Belt-and-braces: an uncaught error here used to drop the whole <head> (no title, no canonical, no OG
    // tags) for the page, which Google then shows as a bare, unranked URL. Always return something real instead.
    const title = (opportunity.shortTitle || opportunity.title || "Opportunity").slice(0, 60);
    return { title, alternates: { canonical }, openGraph: { type: "article", title, url: canonical }, twitter: { card: "summary_large_image", title } };
  }
}

/** Evergreen programme page. Runtime collector cycles publish here without a rebuild. */
export default async function ProgrammePage({ params }: Params) {
  const { programme } = await params;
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
