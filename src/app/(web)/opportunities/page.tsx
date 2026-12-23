import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/web/JsonLd";
import { countryName, type Opportunity } from "@/data";
import { getRuntimeOpportunities } from "@/data/runtime";
import { SITE_URL } from "@/lib/config";
import { currentProgrammeOpportunities, kindOfOpportunity, programmeCanonicalPath, programmeSlugOf } from "@/lib/search";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open scholarships, fellowships and funding deadlines",
  description: "Explore current scholarships, fellowships and funded opportunities with official application deadlines and eligibility. Compare programmes and prepare for your next application on Providia.",
  alternates: { canonical: "/opportunities" },
};

const topics = [
  { href: "/scholarships/for/international-students", title: "International student scholarships", detail: "Funding for applicants across countries and regions" },
  { href: "/scholarships/for/open-to-all-nationalities", title: "Open to all nationalities", detail: "Programmes with worldwide nationality eligibility" },
  { href: "/scholarships/for/fully-funded", title: "Fully funded scholarships", detail: "Compare tuition, stipends, travel and other benefits" },
  { href: "/scholarships/for/phd-funding", title: "PhD and doctoral funding", detail: "Studentships, doctoral awards and research fellowships" },
  { href: "/fellowships", title: "Fellowships", detail: "International fellowships and career-stage funding" },
  { href: "/grants", title: "Research grants", detail: "Research and project funding opportunities" },
];

function dateLabel(iso: string) {
  return new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

function topOpportunityList(opportunities: Opportunity[]) {
  const seen = new Set<string>();
  return opportunities.filter((item) => {
    const slug = programmeSlugOf(item);
    if (seen.has(slug)) return false;
    seen.add(slug);
    return true;
  }).slice(0, 36);
}

/** Dynamic discovery hub: new verified Supabase programmes are discoverable without a Vercel rebuild. */
export default async function OpportunitiesPage() {
  const today = new Date().toISOString().slice(0, 10);
  const open = currentProgrammeOpportunities((await getRuntimeOpportunities()).filter((item) => item.trust === "verified"), today)
    .filter((item) => item.trust === "verified" && item.deadline >= today)
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
  const featured = topOpportunityList(open);
  const scholarships = open.filter((item) => ["scholarship", "bursary", "award"].includes(kindOfOpportunity(item)));

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-8 lg:px-10 lg:pt-12">
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: "Open scholarships and funding opportunities",
        url: SITE_URL + "/opportunities",
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: featured.length,
          itemListElement: featured.map((item, i) => ({
            "@type": "ListItem", position: i + 1,
            name: item.title, url: SITE_URL + programmeCanonicalPath(item),
          })),
        },
      }} />
      <header className="max-w-[850px]">
        <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-accent-soft-ink">Discover · check · prepare</p>
        <h1 className="mt-3 text-[34px] font-[760] leading-[1.08] tracking-[-0.04em] lg:text-[51px]">
          Find an opportunity worth preparing for
        </h1>
        <p className="mt-4 text-[17px] leading-7 text-ink-2">
          Explore real scholarship, fellowship and funding deadlines. Each programme links to the provider&apos;s official source, so you can check whether you qualify before investing time in an application.
        </p>
        <p className="mt-3 text-[14px] text-ink-3">
          {open.length} open opportunities · {scholarships.length} scholarships and education awards in the current catalogue
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/scholarships" className="inline-flex min-h-12 items-center rounded-md bg-accent px-6 text-[15px] font-semibold text-white hover:opacity-95">
            Browse every scholarship
          </Link>
          <Link href="/signup" className="inline-flex min-h-12 items-center rounded-md border border-line bg-surface px-6 text-[15px] font-semibold text-ink hover:bg-surface-2">
            Create a free readiness workspace
          </Link>
        </div>
      </header>

      <section aria-labelledby="browse-topic" className="mt-12">
        <h2 id="browse-topic" className="text-[24px] font-bold tracking-[-0.02em]">Start with what matters to you</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {topics.map((topic) => (
            <li key={topic.href}>
              <Link href={topic.href} className="block h-full rounded-xl border border-line bg-surface p-5 transition-colors hover:bg-surface-2">
                <h3 className="text-[16px] font-bold text-ink">{topic.title}</h3>
                <p className="mt-2 text-[13px] leading-5 text-ink-3">{topic.detail}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="upcoming-deadlines" className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="upcoming-deadlines" className="text-[24px] font-bold tracking-[-0.02em]">
              Upcoming application deadlines
            </h2>
            <p className="mt-1 text-[14px] text-ink-3">Open programme pages, sorted by nearest deadline.</p>
          </div>
          <Link href="/scholarships" className="text-[14px] font-semibold text-accent-soft-ink underline-offset-4 hover:underline">
            See the full catalogue
          </Link>
        </div>
        {featured.length ? (
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((item) => (
              <li key={item.id}>
                <Link href={programmeCanonicalPath(item)} className="flex h-full flex-col rounded-xl border border-line bg-surface p-5 transition-colors hover:bg-surface-2">
                  <span className="text-[12px] font-semibold text-accent-soft-ink">{kindOfOpportunity(item).replaceAll("_", " ")}</span>
                  <h3 className="mt-2 text-[16px] font-semibold leading-[23px] text-ink">{item.shortTitle || item.title}</h3>
                  <p className="mt-2 line-clamp-2 text-[14px] leading-5 text-ink-2">{item.summary}</p>
                  <p className="mt-auto pt-4 text-[13px] text-ink-3">{countryName(item.country)} · Deadline {dateLabel(item.deadline)}</p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-5 text-[15px] text-ink-2">No open programmes are available in the catalogue right now. Check the full scholarship directory for updates.</p>
        )}
        <div className="mt-8 text-center">
          <Link href="/scholarships" className="inline-flex min-h-12 items-center rounded-md border border-line bg-surface px-6 text-[15px] font-semibold text-ink hover:bg-surface-2">
            Explore the entire live scholarship catalogue
          </Link>
        </div>
      </section>
    </div>
  );
}
