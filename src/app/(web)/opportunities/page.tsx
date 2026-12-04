import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/web/JsonLd";
import { countryName } from "@/data";
import { getRuntimeOpportunities } from "@/data/runtime";
import { SITE_URL } from "@/lib/config";
import { kindOfOpportunity, programmeCanonicalPath } from "@/lib/search/taxonomy";
import { openDiscoveryInventory } from "@/lib/search/opportunities-index";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open scholarships, fellowships and funding deadlines",
  description: "Explore current scholarships, fellowships and funded opportunities with official application deadlines and eligibility. Compare programmes and prepare for your next application on Providia.",
  alternates: { canonical: "/opportunities" },
};

const topics = [
  { href: "/scholarships/for/nigerian-students", title: "Scholarships for Nigerian students", detail: "Country-specific eligibility and official deadlines" },
  { href: "/scholarships/for/fully-funded", title: "Fully funded scholarships", detail: "Compare competitive full-award opportunities" },
  { href: "/scholarships/for/masters-and-phd", title: "Master's and PhD funding", detail: "Research programmes and postgraduate awards" },
  { href: "/scholarships/for/closing-soon", title: "Closing soon", detail: "Prioritise applications before deadlines" },
];

function dateLabel(iso: string) {
  return new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

/** Dynamic discovery hub: new verified Supabase programmes are discoverable without a Vercel rebuild. */
export default async function OpportunitiesPage() {
  const today = new Date().toISOString().slice(0, 10);
  const { open, featured, scholarships } = openDiscoveryInventory(await getRuntimeOpportunities(), today);

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1200px] [overflow-wrap:anywhere] px-5 pb-16 pt-8 lg:px-10 lg:pt-12">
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
      <header data-testid="expressive-opportunities" className="rounded-xl border border-line bg-accent-soft px-5 py-6 sm:px-8 sm:py-8">
        <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-accent-soft-ink">Discover · check · prepare</p>
        <h1 className="mt-3 text-[34px] font-[760] leading-[1.08] tracking-[-0.04em] lg:text-[51px]">
          Find an opportunity worth preparing for
        </h1>
        <p className="mt-4 max-w-[68ch] text-[17px] leading-7 text-ink-2">
          Explore real scholarship, fellowship and funding deadlines. Each programme links to the provider&apos;s official source, so you can check whether you qualify before investing time in an application.
        </p>
        <p className="mt-3 text-[14px] text-ink-3">
          {open} open programmes · {scholarships} scholarships and education awards accepting applications by catalogue dates
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/scholarships" className="inline-flex min-h-12 max-w-full items-center rounded-md bg-accent px-6 text-[15px] font-semibold text-accent-ink hover:bg-accent-hover">
            Browse every scholarship
          </Link>
          <Link href="/signup?utm_source=organic&utm_medium=opportunities&utm_campaign=readiness" className="inline-flex min-h-12 max-w-full items-center rounded-md border border-line bg-surface px-6 text-[15px] font-semibold text-ink hover:bg-surface-2">
            Create a free readiness workspace
          </Link>
        </div>
      </header>

      <section aria-labelledby="budget-comparison" className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-6">
        <p className="text-[12px] font-bold uppercase tracking-wide text-accent-soft-ink">Free offline worksheet</p>
        <h2 id="budget-comparison" className="mt-2 text-[22px] font-bold tracking-tight text-ink">Compare what each scholarship would actually cover</h2>
        <p className="mt-2 max-w-[68ch] text-[15px] leading-6 text-ink-2">
          Compare two programmes for the same period and in the same currency. Add tuition, living and upfront costs, then subtract only confirmed grants or waivers that apply to those costs. Keep loans and unconfirmed awards separate. A blank amount means you still need to check it, not that it costs nothing.
        </p>
        <p className="mt-2 max-w-[68ch] text-[14px] leading-5 text-ink-3">
          Check when the funding is paid and what you owe before then. Open the CSV in a spreadsheet or text editor and fill it in on your device. No account or upload needed.
        </p>
        <a href="/downloads/scholarship-cost-comparison.csv" download="providia-scholarship-cost-comparison.csv" className="mt-4 inline-flex min-h-11 max-w-full items-center rounded-md border border-line bg-surface px-4 py-2 text-[14px] font-semibold text-accent-soft-ink underline underline-offset-4 hover:bg-surface-2">
          Download the scholarship cost comparison (CSV)
        </a>
      </section>

      <section aria-labelledby="browse-topic" className="mt-12">
        <h2 id="browse-topic" className="text-[24px] font-bold tracking-[-0.02em]">Start with what matters to you</h2>
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
            <p className="mt-1 text-[14px] text-ink-3">Open programme pages, sorted by nearest deadline. Confirm the exact cutoff on the provider’s site.</p>
          </div>
          <Link href="/scholarships" className="text-[14px] font-semibold text-accent-soft-ink underline-offset-4 hover:underline">
            See the full catalogue
          </Link>
        </div>
        {featured.length ? (
          <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((item) => (
              <li key={item.id}>
                <Link href={programmeCanonicalPath(item)} className="flex h-full min-w-0 flex-col rounded-xl border border-line bg-surface p-5 transition-colors hover:bg-surface-2">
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
          <Link href="/scholarships" className="inline-flex min-h-12 max-w-full items-center rounded-md border border-line bg-surface px-6 text-[15px] font-semibold text-ink hover:bg-surface-2">
            Explore the entire live scholarship catalogue
          </Link>
        </div>
      </section>
    </div>
  );
}
