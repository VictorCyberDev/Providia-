import type { Metadata } from "next";
import Link from "next/link";
import { Globe2, SearchX, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StateView } from "@/components/ui/States";
import { AdSlot } from "@/components/web/AdSlot";
import { DiscoveryAcquisition } from "@/components/web/DiscoveryAcquisition";
import { PublicCard } from "@/components/web/HubList";
import { BROWSE_COUNTRIES, countrySlug } from "@/components/web/countries";
import { countryName, getOpportunities, toCardOpportunity } from "@/data";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { TOPICS, cycle } from "@/components/web/topics";
import { NATIONALITY_OPTS, destinationsOf } from "@/data/global";
import { normalizeSearchQuery, searchIndexability, searchOpportunities, type SearchParamsLike } from "@/lib/search";
import { JsonLd } from "@/components/web/JsonLd";
import { collectionPageLd } from "@/lib/jsonld";

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParamsLike> }): Promise<Metadata> {
  const raw = await searchParams;
  const { q, nationality: applicantCountry, study: destination } = normalizeSearchQuery(raw);
  const indexability = searchIndexability(raw);
  const forApplicant = applicantCountry ? ` for ${countryName(applicantCountry)} applicants` : "";
  const inDestination = destination ? ` in ${countryName(destination)}` : " worldwide";
  return {
    title: q ? `Scholarship search results for “${q}”` : `Scholarships${inDestination}${forApplicant} ${cycle()}`,
    description: q
      ? `Search Providia's current scholarship and funding opportunities for ${q}.`
      : `Explore open scholarships and funding opportunities${inDestination}${forApplicant}, with deadlines, eligibility, funding and official-source checking context.`,
    alternates: { canonical: indexability.canonical },
    robots: indexability.index ? undefined : { index: false, follow: indexability.follow },
  };
}

const LEVEL_OPTIONS = [
  { value: "secondary", label: "Secondary school" },
  { value: "undergraduate", label: "Undergraduate" },
  { value: "postgraduate", label: "Postgraduate" },
] as const;
const FIELD_OPTIONS = [
  { value: "engineering", label: "Engineering" },
  { value: "medicine", label: "Medicine" },
  { value: "law", label: "Law" },
  { value: "business", label: "Business" },
  { value: "science", label: "Science" },
  { value: "computing", label: "Computing" },
  { value: "arts", label: "Arts" },
  { value: "any", label: "Any field" },
] as const;
const FUNDING_OPTIONS = [
  { value: "full", label: "Fully funded" },
  { value: "partial", label: "Partial funding" },
  { value: "stipend", label: "Stipend" },
  { value: "travel", label: "Travel support" },
] as const;
const KIND_OPTIONS = [
  { value: "scholarship", label: "Scholarship" },
  { value: "bursary", label: "Bursary" },
  { value: "fellowship", label: "Fellowship" },
  { value: "grant", label: "Grant" },
  { value: "award", label: "Award" },
  { value: "competition", label: "Competition" },
  { value: "internship", label: "Internship" },
  { value: "graduate_programme", label: "Graduate programme" },
  { value: "traineeship", label: "Traineeship" },
  { value: "accelerator", label: "Accelerator" },
  { value: "research_opportunity", label: "Research opportunity" },
  { value: "exchange", label: "Exchange" },
  { value: "training", label: "Training" },
  { value: "conference", label: "Conference" },
] as const;

const labelFrom = (options: readonly { value: string; label: string }[], value: string) => options.find((option) => option.value === value)?.label ?? value;

/** Public discovery is Worldwide by default. Any applicant/destination filter is explicit query input. */
export default async function ScholarshipsHub({ searchParams }: { searchParams: Promise<SearchParamsLike> }) {
  const raw = await searchParams;
  const query = normalizeSearchQuery(raw);
  const { q, nationality: applicantCountry, study: destination, level, field, funding, kind } = query;
  const needle = q.trim().toLowerCase();

  const allOpen = getOpportunities().filter((opportunity) => opportunity.trust !== "warning" && daysLeft(opportunity.deadline) >= 0);
  const destinations = destinationsOf(allOpen);
  const open = searchOpportunities(getOpportunities(), raw).items;

  const selected = { q, nationality: applicantCountry, study: destination, level, field, funding, kind };
  const hrefWithout = (omit: keyof typeof selected) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(selected)) if (key !== omit && value) params.set(key, value);
    return params.size ? `/scholarships?${params.toString()}` : "/scholarships";
  };
  const activeFilters = [
    q ? { key: "q" as const, label: `Search: ${q}` } : null,
    applicantCountry ? { key: "nationality" as const, label: `Applicant country: ${countryName(applicantCountry)}` } : null,
    destination ? { key: "study" as const, label: `Destination: ${countryName(destination)}` } : null,
    level ? { key: "level" as const, label: labelFrom(LEVEL_OPTIONS, level) } : null,
    field ? { key: "field" as const, label: labelFrom(FIELD_OPTIONS, field) } : null,
    funding ? { key: "funding" as const, label: labelFrom(FUNDING_OPTIONS, funding) } : null,
    kind ? { key: "kind" as const, label: labelFrom(KIND_OPTIONS, kind) } : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));
  const advancedActive = Boolean(level || field || funding || kind);
  const heading = needle
    ? `Results for “${q.trim()}”`
    : destination || applicantCountry
      ? `Scholarships${destination ? ` in ${countryName(destination)}` : ""}${applicantCountry ? ` for ${countryName(applicantCountry)} applicants` : ""}`
      : "Worldwide scholarships";

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-6 lg:px-10 lg:pt-12">
      <JsonLd data={collectionPageLd({ path: searchIndexability(raw).canonical, name: heading, description: "Open scholarships and funding opportunities with deadlines and official sources.", items: open })} />
      <header className="mb-8 flex flex-col gap-2.5">
        <div className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.08em] text-accent-soft-ink"><Globe2 aria-hidden className="size-4" /> Worldwide by default</div>
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">{heading}</h1>
        <p className="max-w-[820px] text-[15px] leading-6 text-ink-3"><span className="tabular">{open.length}</span> open · {query.sort === "relevance" ? "best text matches first" : "nearest deadlines first"}. Providia does not infer your home market; applicant and destination filters below apply only when you choose them.</p>

        <form action="/scholarships" role="search" className="mt-2 max-w-[960px] rounded-xl border border-line bg-surface p-3 shadow-[0_1px_3px_rgb(13_19_16/0.05)] sm:p-4">
          <div className="flex flex-wrap gap-2">
            <label htmlFor="hub-q" className="sr-only">Search scholarships</label>
            <input id="hub-q" name="q" type="search" defaultValue={q} placeholder="Search by name, subject or destination" className="h-[54px] min-w-[220px] flex-1 rounded-md border-[1.5px] border-line bg-bg px-4 text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-none" />
            <label htmlFor="hub-nat" className="sr-only">Applicant citizenship or eligible-country context</label>
            <select id="hub-nat" name="nationality" defaultValue={applicantCountry} className="h-[54px] min-w-0 rounded-md border-[1.5px] border-line bg-bg px-3 text-[15px] text-ink focus:border-accent focus-visible:outline-none">
              <option value="">Any applicant country</option>
              {NATIONALITY_OPTS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <label htmlFor="hub-study" className="sr-only">Destination</label>
            <select id="hub-study" name="study" defaultValue={destination} className="h-[54px] min-w-0 rounded-md border-[1.5px] border-line bg-bg px-3 text-[15px] text-ink focus:border-accent focus-visible:outline-none">
              <option value="">Any destination</option>
              {destinations.map((option) => <option key={option.value} value={option.value}>{option.label} ({option.n})</option>)}
            </select>
            <Button type="submit" variant="secondary">Search</Button>
          </div>

          <details className="mt-3 border-t border-line pt-3" open={advancedActive}>
            <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-full px-2 text-[14px] font-semibold text-ink-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"><SlidersHorizontal aria-hidden className="size-4" />More filters{advancedActive ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[12px] text-accent-soft-ink">Active</span> : null}</summary>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <FilterSelect id="hub-level" name="level" label="Study level" value={level} options={LEVEL_OPTIONS} empty="Any level" />
              <FilterSelect id="hub-field" name="field" label="Field" value={field} options={FIELD_OPTIONS.filter((option) => option.value !== "any")} empty="Any field" />
              <FilterSelect id="hub-funding" name="funding" label="Funding" value={funding} options={FUNDING_OPTIONS} empty="Any funding" />
              <FilterSelect id="hub-kind" name="kind" label="Opportunity type" value={kind} options={KIND_OPTIONS} empty="Any type" />
            </div>
          </details>
        </form>

        {activeFilters.length ? <div className="flex flex-wrap items-center gap-2" aria-label="Active filters"><span className="text-[13px] font-semibold text-ink-3">Active</span>{activeFilters.map((item) => <Link key={item.key} href={hrefWithout(item.key)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[13px] font-semibold text-ink-2 hover:text-ink" aria-label={`Remove ${item.label}`}>{item.label}<X aria-hidden className="size-3.5" /></Link>)}<Link href="/scholarships" className="inline-flex min-h-9 items-center px-2 text-[13px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">Clear all</Link></div> : null}

        <div className="mt-1 flex flex-wrap items-center gap-2"><DiscoveryAcquisition /><span className="text-[13px] text-ink-3">Sharing preserves this explicit discovery view and does not change ranking.</span></div>
        <nav aria-label="Scholarship lists" className="mt-3"><ul className="flex flex-wrap gap-2">{TOPICS.slice(0, 8).map((topic) => <li key={topic.slug}><Link href={`/scholarships/for/${topic.slug}`} className="inline-flex min-h-9 items-center rounded-full bg-surface px-3.5 text-[14px] font-medium text-ink-2 shadow-1 hover:text-ink">{topic.title}</Link></li>)}</ul></nav>
      </header>

      {open.length === 0 ? (
        <div className="flex flex-col gap-6">
          <StateView icon={<SearchX aria-hidden />} title="Nothing matches that yet" body="Try removing one filter, using a shorter search, or browse a curated opportunity type below." action={<Button href="/scholarships" variant="secondary" size="md">Clear all filters</Button>} />
          <nav aria-label="Explore other funding" className="mx-auto w-full max-w-[760px] rounded-xl border border-line bg-surface p-5"><p className="mb-3 text-[14px] font-semibold text-ink">Explore another route</p><ul className="flex flex-wrap gap-2">{[["/opportunities", "All opportunities"], ["/fellowships", "Fellowships"], ["/grants", "Grants"], ["/competitions", "Competitions"], ["/scholarships/for/fully-funded", "Fully funded"]].map(([href, label]) => <li key={href}><Link href={href} className="inline-flex min-h-10 items-center rounded-full bg-surface-2 px-4 text-[14px] font-semibold text-ink-2 hover:text-ink">{label}</Link></li>)}</ul></nav>
        </div>
      ) : (
        <section aria-labelledby="worldwide-results" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[12px] font-bold uppercase tracking-[0.08em] text-accent-soft-ink">Worldwide discovery</p><h2 id="worldwide-results" className="mt-1 text-[24px] font-bold tracking-[-0.025em]">{open.length} opportunities in this view</h2></div><p className="max-w-[520px] text-[13px] leading-5 text-ink-3">Results are not partitioned into a presumed local market. Use destination and applicant-country filters when they are relevant to you.</p></div>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{open.map((opportunity) => <li key={opportunity.id} className="flex"><PublicCard o={toCardOpportunity(opportunity)} /></li>)}</ul>
          <AdSlot height={90} className="mt-4" />
        </section>
      )}

      <section id="countries" aria-labelledby="countries-h" className="mt-12 scroll-mt-24">
        <h2 id="countries-h" className="mb-2 text-[22px] font-bold tracking-[-0.02em]">Browse by destination country</h2>
        <p className="mb-4 max-w-[720px] text-[14px] leading-6 text-ink-3">Country pages are destination lenses. They do not set or infer your citizenship, residence or education system.</p>
        <ul className="flex flex-wrap gap-2.5">{BROWSE_COUNTRIES.map((country) => <li key={country}><Link href={`/scholarships/${countrySlug(country)}`} className="inline-flex h-11 items-center rounded-full bg-surface px-[18px] text-[15px] font-semibold text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)] hover:text-ink">{countryName(country)}</Link></li>)}</ul>
      </section>
      <p className="mt-8 text-[14px] text-ink-3">We leave out listings that show scam signs. <Link href="/check" className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">Check an opportunity</Link> if something looks off.</p>
    </div>
  );
}

function FilterSelect({ id, name, label, value, options, empty }: { id: string; name: string; label: string; value: string; options: readonly { value: string; label: string }[]; empty: string }) {
  return <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-3" htmlFor={id}>{label}<select id={id} name={name} defaultValue={value} className="h-11 rounded-md border border-line bg-bg px-3 text-[14px] font-normal text-ink focus:border-accent focus-visible:outline-none"><option value="">{empty}</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
}
