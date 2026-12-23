import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArticleView } from "@/components/article/ArticleView";
import { RuntimeOpportunityArticle } from "@/components/article/RuntimeOpportunityArticle";
import { OpportunityProvenance } from "@/components/provenance/OpportunityProvenance";
import { JsonLd } from "@/components/web/JsonLd";
import { getOpportunities, type Opportunity } from "@/data";
import { getRuntimeOpportunities } from "@/data/runtime";
import { SITE_URL } from "@/lib/config";
import { opportunityIntentMetadata, opportunityMetadata } from "@/lib/seo";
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
  return [...new Set(getOpportunities().filter((o) => o.trust === "verified").map(programmeSlugOf))].map((programme) => ({ programme }));
}

function resolveProgramme(programme: string, opportunities: Opportunity[]) {
  const canonical = selectProgrammeCycle(programmeCycles(opportunities, programme));
  if (canonical) return canonical;
  const legacy = opportunities.find((item) => item.slug === programme || item.id === programme);
  return legacy ? selectProgrammeCycle(programmeCycles(opportunities, programmeSlugOf(legacy))) : undefined;
}

async function resolveRuntimeProgramme(programme: string) {
  return resolveProgramme(programme, await getRuntimeOpportunities());
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { programme } = await params;
  const opportunity = await resolveRuntimeProgramme(programme);
  if (!opportunity) return { title: "Opportunity not found", robots: { index: false, follow: true } };
  const canonical = programmeCanonicalPath(opportunity);
  if (opportunity.trust === "unverified") {
    const title = `${opportunity.shortTitle || opportunity.title} — verification pending | Providia`;
    return {
      title,
      description: "Providia is rechecking this listing against the provider's official information. It is not currently presented as a verified active opportunity.",
      alternates: { canonical },
      robots: { index: false, follow: true },
    };
  }
  return opportunity.article?.authorship === "automated"
    ? opportunityIntentMetadata(opportunity, canonical)
    : opportunityMetadata(opportunity, canonical);
}

/** Evergreen programme page. Runtime collector cycles publish here without a rebuild. */
export default async function ProgrammePage({ params }: Params) {
  const { programme } = await params;
  const runtimeOpportunities = await getRuntimeOpportunities();
  const opportunity = resolveProgramme(programme, runtimeOpportunities);
  if (!opportunity) notFound();
  if (programmeSlugOf(opportunity) !== programme) redirect(programmeCanonicalPath(opportunity));
  if (opportunity.trust === "unverified") {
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

  const today = new Date().toISOString().slice(0, 10);
  const relevance = (candidate: Opportunity) => {
    const sameDestination = candidate.country !== "XX" && candidate.country === opportunity.country;
    const destinationOverlap = Boolean(candidate.destinationNames?.some((name) => opportunity.destinationNames?.includes(name)));
    const sharedSubjects = candidate.fields.some((field) => field !== "any" && opportunity.fields.includes(field));
    const sameType = kindOfOpportunity(candidate) === kindOfOpportunity(opportunity) && kindOfOpportunity(opportunity) !== "other";
    return Number(sameDestination || destinationOverlap) * 2 + Number(sharedSubjects) * 3 + Number(sameType);
  };
  const related = runtimeOpportunities
    .filter((candidate) =>
      candidate.slug !== opportunity.slug &&
      programmeSlugOf(candidate) !== programmeSlugOf(opportunity) &&
      candidate.trust === "verified" &&
      (candidate.deadline ? candidate.deadline >= today : candidate.deadlineUnconfirmed === true) &&
      relevance(candidate) > 0,
    )
    .sort((a, b) => relevance(b) - relevance(a) || (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31"))
    .slice(0, 3);

  const editorial = resolveProgramme(programme, getOpportunities());
  const canonicalPath = programmeCanonicalPath(opportunity);
  const url = `${SITE_URL}${canonicalPath}`;
  const opportunityKind = kindOfOpportunity(opportunity);
  const taxonomySlug = taxonomyForKind(opportunityKind);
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
                "@type": opportunityKind === "grant" ? "MonetaryGrant" : "Thing",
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
      {editorial?.slug === opportunity.slug && editorial.trust === "verified" ? <ArticleView slug={opportunity.slug} mode="public" /> : <RuntimeOpportunityArticle opportunity={opportunity} related={related} />}
      <OpportunityProvenance opportunity={opportunity} />
    </>
  );
}
