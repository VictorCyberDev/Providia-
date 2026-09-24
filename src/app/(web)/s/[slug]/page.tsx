import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleView } from "@/components/article/ArticleView";
import { getOpportunities, getOpportunity } from "@/data";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getOpportunities().map((o) => ({ slug: o.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const o = getOpportunity(slug);
  if (!o) return { title: "Scholarship not found" };
  if (o.trust === "warning") return { title: `Warning: likely scam — ${o.shortTitle}`, description: "Scam Shield flagged this listing. Don’t pay or share bank details." };
  return { title: o.article?.headline ?? o.title, description: o.article?.dek ?? o.summary };
}

/** Public article (ad placeholders for signed-out readers only). Sample data; never indexed in the demo build. */
export default async function PublicArticlePage({ params }: Params) {
  const { slug } = await params;
  const o = getOpportunity(slug);
  if (!o || o.slug !== slug) notFound();
  return <ArticleView slug={o.slug} mode="public" />;
}
