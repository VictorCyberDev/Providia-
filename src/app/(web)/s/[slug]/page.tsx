import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ArticleView } from "@/components/article/ArticleView";
import { getOpportunities, getOpportunity } from "@/data";
import { programmeCanonicalPath } from "@/lib/search";
import { scholarshipMetadata } from "@/lib/seo";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getOpportunities().map((o) => ({ slug: o.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const opportunity = getOpportunity(slug);
  if (!opportunity) return { title: "Opportunity not found", robots: { index: false, follow: true } };
  if (opportunity.trust === "warning") return scholarshipMetadata(opportunity, `/s/${opportunity.slug}`);
  return { ...scholarshipMetadata(opportunity, programmeCanonicalPath(opportunity)), robots: { index: false, follow: true } };
}

/**
 * Legacy cycle URLs remain valid forever. Public, non-warning cycles permanently redirect to the
 * evergreen programme URL; warning pages stay at the legacy path so Scam Shield evidence is preserved.
 */
export default async function LegacyOpportunityPage({ params }: Params) {
  const { slug } = await params;
  const opportunity = getOpportunity(slug);
  if (!opportunity || opportunity.slug !== slug) notFound();
  if (opportunity.trust === "warning") return <ArticleView slug={opportunity.slug} mode="public" />;
  permanentRedirect(programmeCanonicalPath(opportunity));
}
