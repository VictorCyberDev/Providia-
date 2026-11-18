import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleView } from "@/components/article/ArticleView";
import { getRuntimeOpportunity } from "@/data/runtime";

type Params = { params: Promise<{ slug: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const o = await getRuntimeOpportunity(slug);
  return { title: o ? o.shortTitle : "Scholarship not found" };
}

/** In-app article: same template, NO ads, Insight mapped to the Vault. */
export default async function AppArticlePage({ params }: Params) {
  const { slug } = await params;
  const o = await getRuntimeOpportunity(slug);
  if (!o || o.slug !== slug) notFound();
  return <ArticleView slug={o.slug} mode="app" opportunity={o} />;
}
