import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ArticleView } from "@/components/article/ArticleView";
import { getOpportunities } from "@/data";
import { getRuntimeOpportunity, getRuntimeOpportunityArchive } from "@/data/runtime";
import { programmeCanonicalPath } from "@/lib/search";
import { scholarshipMetadata } from "@/lib/seo";

type Params = { params: Promise<{ slug: string }> };

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return getOpportunities().map((o) => ({ slug: o.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const opportunity = await getRuntimeOpportunity(slug) ?? await getRuntimeOpportunityArchive(slug);
  if (!opportunity) return { title: "Opportunity not found", robots: { index: false, follow: true } };
  if (opportunity.trust === "warning") return scholarshipMetadata(opportunity, `/s/${opportunity.slug}`);
  return { ...scholarshipMetadata(opportunity, programmeCanonicalPath(opportunity)), robots: { index: false, follow: true } };
}

/** Legacy cycle URLs resolve against the live catalogue and redirect to the evergreen programme URL. */
export default async function LegacyOpportunityPage({ params }: Params) {
  const { slug } = await params;
  const opportunity = await getRuntimeOpportunity(slug) ?? await getRuntimeOpportunityArchive(slug);
  if (!opportunity || opportunity.slug !== slug) notFound();
  if (opportunity.trust === "warning") return <ArticleView slug={opportunity.slug} mode="public" />;
  permanentRedirect(programmeCanonicalPath(opportunity));
}
