import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { HubList } from "@/components/web/HubList";
import { codeFromSlug, countryInName, countrySlug, demonym, hubCountries } from "@/components/web/countries";
import { countryName, getOpportunities } from "@/data";
import { USUALLY_NEED } from "@/data/matrix";
import { daysLeft } from "@/components/opportunity/DeadlineChip";

export function generateStaticParams() {
  return hubCountries().map((c) => ({ country: countrySlug(c) }));
}

export async function generateMetadata({ params }: { params: Promise<{ country: string }> }): Promise<Metadata> {
  const { country } = await params;
  const code = codeFromSlug(country);
  if (!code) return { title: "Scholarships" };
  return {
    title: `Scholarships in ${countryInName(code)}`,
    description: `Open scholarships in ${countryInName(code)}, checked against official sources, and what ${demonym(code)} applicants usually need. Sample data.`,
    alternates: { canonical: `/scholarships/${country}` },
  };
}

/** Country hub (SiteStructure board, note n6): never a thin list — human intro + matrix-backed block. */
export default async function CountryHub({ params }: { params: Promise<{ country: string }> }) {
  const { country } = await params;
  const code = codeFromSlug(country);
  if (!code) notFound();

  // Warning listings are excluded from hubs entirely (no ads can sit next to them).
  const listings = getOpportunities()
    .filter((o) => o.trust !== "warning" && daysLeft(o.deadline) >= 0)
    .filter((o) => o.country === code || (Array.isArray(o.eligibility.countries) && o.eligibility.countries.includes(code)))
    .sort((a, b) => Number(a.country !== code) - Number(b.country !== code) || a.deadline.localeCompare(b.deadline));
  const need = USUALLY_NEED[code];
  const name = countryName(code);

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-6 lg:px-10 lg:pt-12">
      <nav aria-label="Breadcrumb" className="mb-3 text-[14px] text-ink-3">
        <Link href="/scholarships" className="hover:text-ink">
          Scholarships
        </Link>{" "}
        / <span aria-current="page">{name}</span>
      </nav>
      <header className="mb-6 flex flex-col gap-2.5">
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">Scholarships in {countryInName(code)}</h1>
        <p className="text-[15px] text-ink-3">
          <span className="tabular">{listings.length}</span> open · updated today ·{" "}
          <a href="#usually-need" className="font-medium text-accent-soft-ink underline underline-offset-[3px]">
            what {demonym(code)} applicants usually need
          </a>
        </p>
        <p className="max-w-[680px] text-[17px] leading-[26px] text-ink-2">
          Every listing below links to its official source and shows when we last checked it. Local awards come first; open ones from abroad that accept applicants from{" "}
          {countryInName(code)} follow. All listings in this demo are fictional samples.
        </p>
      </header>

      <HubList ids={listings.map((o) => o.id)} countryLabel={countryInName(code)} />

      <section id="usually-need" aria-labelledby="need-h" className="mt-10 scroll-mt-24 rounded-lg bg-surface p-5 shadow-1 sm:p-6">
        <div className="flex items-start gap-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-sm bg-accent-soft text-accent-soft-ink">
            <ClipboardList aria-hidden strokeWidth={1.8} className="size-5" />
          </span>
          <div className="flex flex-col gap-1.5">
            <h2 id="need-h" className="text-[17px] font-[650]">
              What you’ll usually need in {countryInName(code)}
            </h2>
            {need ? (
              <>
                <p className="text-[15px] leading-[22px] text-ink-2">{need.text}</p>
                <p className="text-[13px] text-ink-3">{need.sources} Each scholarship’s own list always wins.</p>
              </>
            ) : (
              <p className="text-[15px] leading-[22px] text-ink-2">
                We haven’t mapped requirements for {name} yet. Each listing shows exactly what that scholarship asks for.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
