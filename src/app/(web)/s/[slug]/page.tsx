import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleView } from "@/components/article/ArticleView";
import { countryName, getOpportunities, getOpportunity } from "@/data";
import { JsonLd } from "@/components/web/JsonLd";
import { SITE_URL } from "@/lib/config";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getOpportunities().map((o) => ({ slug: o.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const o = getOpportunity(slug);
  if (!o) return { title: "Scholarship not found" };
  if (o.trust === "warning") return { title: `Warning: likely scam — ${o.shortTitle}`, description: "Scam Shield flagged this listing. Don’t pay or share bank details." };
  return { title: o.article?.headline ?? o.title, description: o.article?.dek ?? o.summary, alternates: { canonical: `/s/${o.slug}` }, openGraph: { type: "article", title: o.title, description: o.summary } };
}

/** Public article (ads for signed-out readers only, when ads are on). */
export default async function PublicArticlePage({ params }: Params) {
  const { slug } = await params;
  const o = getOpportunity(slug);
  if (!o || o.slug !== slug) notFound();
  const url = `${SITE_URL}/s/${o.slug}`;
  return (
    <>
      {o.trust !== "warning" && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Article",
                headline: o.title,
                description: o.summary,
                dateModified: o.lastVerified,
                mainEntityOfPage: url,
                about: { "@type": "MonetaryGrant", name: o.title, funder: { "@type": "Organization", name: o.provider }, url: o.officialUrl, ...(o.amountText ? { description: o.amountText } : {}) },
                publisher: { "@type": "Organization", name: "Providia", url: SITE_URL },
              },
              {
                "@type": "BreadcrumbList",
                itemListElement: [
                  { "@type": "ListItem", position: 1, name: "Scholarships", item: `${SITE_URL}/scholarships` },
                  { "@type": "ListItem", position: 2, name: countryName(o.country), item: `${SITE_URL}/scholarships` },
                  { "@type": "ListItem", position: 3, name: o.shortTitle, item: url },
                ],
              },
            ],
          }}
        />
      )}
      <ArticleView slug={o.slug} mode="public" />
    </>
  );
}
