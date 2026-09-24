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
  return { title: o ? o.shortTitle : "Scholarship not found" };
}

/** In-app article: same template, NO ads, Insight mapped to the Vault. */
export default async function AppArticlePage({ params }: Params) {
  const { slug } = await params;
  const o = getOpportunity(slug);
  if (!o || o.slug !== slug) notFound();
  return <ArticleView slug={o.slug} mode="app" />;
}
