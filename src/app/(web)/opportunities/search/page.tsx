import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { SearchX, X } from "lucide-react";
import { StateView } from "@/components/ui/States";
import { Button } from "@/components/ui/Button";
import { PublicCard } from "@/components/web/HubList";
import { countryName, regionFor, toCardOpportunity, type Opportunity } from "@/data";
import { getRuntimeOpportunities } from "@/data/runtime";
import { NATIONALITY_OPTS, destinationsOf } from "@/data/global";
import { normalizeSearchQuery, searchOpportunities, type SearchParamsLike } from "@/lib/search";

type Search = Promise<SearchParamsLike>;

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Search verified opportunities | Providia",
    description: "Search verified scholarships, fellowships, grants, research positions, internships, training programmes and other opportunities across countries and fields.",
    alternates: { canonical: "/opportunities" },
    robots: { index: false, follow: true },
  };
}

const GROUPS = [
  { key: "local", label: "Local" },
  { key: "africa", label: "Africa" },
  { key: "global", label: "Global" },
] as const;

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
] as const;

const FUNDING_OPTIONS = [
  { value: "full", label: "Fully funded" },
  { value: "partial", label: "Partial funding" },
  { value: "stipend", label: "Stipend support" },
  { value: "travel", label: "Travel support" },
  { value: "non_monetary", label: "Non-monetary support" },
] as const;

const KIND_OPTIONS = [
  { value: "scholarship", label: "Scholarship" },
  { value: "bursary", label: "Bursary" },
  { value: "fellowship", label: "Fellowship" },
  { value: "grant", label: "Grant" },
  { value: "award", label: "Award" },
  { value: "competition", label: "Competition" },
  { value: "internship", label: "Internship" },
  { value: "apprenticeship", label: "Apprenticeship" },
  { value: "graduate_programme", label: "Graduate programme" },
  { value: "traineeship", label: "Traineeship" },
  { value: "job", label: "Job / research position" },
  { value: "accelerator", label: "Accelerator" },
  { value: "research_opportunity", label: "Research opportunity" },
  { value: "exchange", label: "Exchange programme" },
  { value: "training", label: "Training programme" },
  { value: "conference", label: "Conference" },
] as const;

const labelFrom = (options: readonly { value: string; label: string }[], value: string) =>
  options.find((option) => option.value === value)?.label ?? value;

export default async function OpportunitySearchPage({ searchParams }: { searchParams: Search }) {
  const raw = await searchParams;
  const query = normalizeSearchQuery(raw);
  const { q, nationality, study, level, field, funding, kind } = query;
  const jar = await cookies();
  const cookieCountry = jar.get("pv_country")?.value;
  const viewer = cookieCountry && /^[A-Z]{2}$/.test(cookieCountry) ? cookieCountry : "";
  const catalogue = await getRuntimeOpportunities();
  const results = searchOpportunities(catalogue, raw);
  const open = results.items;
  const destinations = destinationsOf(open);
  const grouped: Record<string, Opportunity[]> = { local: [], africa: [], global: [] };
  open.forEach((opportunity) => grouped[regionFor(opportunity, viewer)]!.push(opportunity));

  const selected = { q, nationality, study, level, field, funding, kind };
  const hrefWithout = (omit: keyof typeof selected) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(selected)) if (key !== omit && value) params.set(key, value);
    const search = params.toString();
    return search ? `/opportunities/search?${search}` : "/opportunities/search";
  };
  const activeFilters = [
    q ? { key: "q" as const, label: `Search: ${q}` } : null,
    nationality ? { key: "nationality" as const, label: `Nationality: ${countryName(nationality)}` } : null,
    study ? { key: "study" as const, label: `Location / destination: ${countryName(study)}` } : null,
    level ? { key: "level" as const, label: labelFrom(LEVEL_OPTIONS, level) } : null,
    field ? { key: "field" as const, label: labelFrom(FIELD_OPTIONS, field) } : null,
    funding ? { key: "funding" as const, label: labelFrom(FUNDING_OPTIONS, funding) } : null,
    kind ? { key: "kind" as const, label: labelFrom(KIND_OPTIONS, kind) } : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));
  const advancedActive = Boolean(level || field || funding || kind);
  const heading = q ? `Results for “${q}”` : "Search all opportunities";

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-6 lg:px-10 lg:pt-12">
      <header className="mb-8 flex flex-col gap-2.5">
        <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">Providia opportunity search</p>
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">{heading}</h1>
        <p className="text-[15px] text-ink-3">
          <span className="tabular">{open.length}</span> verified results · {query.sort === "relevance" ? "best text matches first" : "published deadlines first"} · {viewer ? `local to ${countryName(viewer)} first` : "global results; choose a country to prioritize local opportunities"}
        </p>

        <form action="/opportunities/search" role="search" className="mt-2 max-w-[1000px] rounded-xl border border-line bg-surface p-3 shadow-[0_1px_3px_rgb(13_19_16/0.05)] sm:p-4">
          <div className="flex flex-wrap gap-2">
            <label htmlFor="op-q" className="sr-only">Search opportunities</label>
            <input id="op-q" name="q" type="search" defaultValue={q} placeholder="Search by name, provider, subject or destination" className="h-[54px] min-w-[220px] flex-1 rounded-md border-[1.5px] border-line bg-bg px-4 text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-none" />
            <label htmlFor="op-nationality" className="sr-only">Nationality or eligibility country</label>
            <select id="op-nationality" name="nationality" defaultValue={nationality} className="h-[54px] min-w-0 rounded-md border-[1.5px] border-line bg-bg px-3 text-[15px] text-ink focus:border-accent focus-visible:outline-none">
              <option value="">Any nationality</option>
              {NATIONALITY_OPTS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <label htmlFor="op-study" className="sr-only">Location or destination</label>
            <select id="op-study" name="study" defaultValue={study} className="h-[54px] min-w-0 rounded-md border-[1.5px] border-line bg-bg px-3 text-[15px] text-ink focus:border-accent focus-visible:outline-none">
              <option value="">Any location / destination</option>
              {destinations.map((option) => <option key={option.value} value={option.value}>{option.label} ({option.n})</option>)}
            </select>
            <Button type="submit" variant="secondary">Search</Button>
          </div>

          <details className="mt-3 border-t border-line pt-3" open={advancedActive}>
            <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-full px-2 text-[14px] font-semibold text-ink-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
              More filters
              {advancedActive ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[12px] text-accent-soft-ink">Active</span> : null}
            </summary>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-3" htmlFor="op-level">
                Academic level
                <select id="op-level" name="level" defaultValue={level} className="h-11 rounded-md border border-line bg-bg px-3 text-[14px] font-normal text-ink focus:border-accent focus-visible:outline-none">
                  <option value="">Any level</option>
                  {LEVEL_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-3" htmlFor="op-field">
                Subject / field
                <select id="op-field" name="field" defaultValue={field} className="h-11 rounded-md border border-line bg-bg px-3 text-[14px] font-normal text-ink focus:border-accent focus-visible:outline-none">
                  <option value="">Any field</option>
                  {FIELD_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-3" htmlFor="op-funding">
                Funding / support
                <select id="op-funding" name="funding" defaultValue={funding} className="h-11 rounded-md border border-line bg-bg px-3 text-[14px] font-normal text-ink focus:border-accent focus-visible:outline-none">
                  <option value="">Any support type</option>
                  {FUNDING_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-3" htmlFor="op-kind">
                Opportunity type
                <select id="op-kind" name="kind" defaultValue={kind} className="h-11 rounded-md border border-line bg-bg px-3 text-[14px] font-normal text-ink focus:border-accent focus-visible:outline-none">
                  <option value="">Any type</option>
                  {KIND_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
            </div>
          </details>
        </form>

        {activeFilters.length ? (
          <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
            <span className="text-[13px] font-semibold text-ink-3">Active filters</span>
            {activeFilters.map((item) => (
              <Link key={item.key} href={hrefWithout(item.key)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[13px] font-semibold text-ink-2 hover:text-ink" aria-label={`Remove ${item.label}`}>
                {item.label}<X aria-hidden className="size-3.5" />
              </Link>
            ))}
            <Link href="/opportunities/search" className="inline-flex min-h-9 items-center px-2 text-[13px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">Clear all</Link>
          </div>
        ) : null}
      </header>

      {open.length === 0 ? (
        <div className="flex flex-col gap-6">
          <StateView icon={<SearchX aria-hidden />} title="No verified opportunities match those filters" body="Try removing a filter, using a shorter search, or searching for a broader opportunity type." action={<Button href="/opportunities/search" variant="secondary" size="md">Clear all filters</Button>} />
          <nav aria-label="Explore opportunity categories" className="mx-auto w-full max-w-[760px] rounded-xl border border-line bg-surface p-5">
            <p className="mb-3 text-[14px] font-semibold text-ink">Explore another category</p>
            <ul className="flex flex-wrap gap-2">
              {[
                ["/scholarships", "Scholarships"],
                ["/fellowships", "Fellowships"],
                ["/grants", "Grants"],
                ["/competitions", "Competitions"],
                ["/careers", "Career opportunities"],
                ["/learn", "Learning resources"],
              ].map(([href, label]) => <li key={href}><Link href={href} className="inline-flex min-h-10 items-center rounded-full bg-surface-2 px-4 text-[14px] font-semibold text-ink-2 hover:text-ink">{label}</Link></li>)}
            </ul>
          </nav>
        </div>
      ) : (
        <div className="flex flex-col gap-10">
          {GROUPS.map((group) => grouped[group.key]!.length ? (
            <section key={group.key} aria-labelledby={`g-${group.key}`} className="flex flex-col gap-3.5">
              <h2 id={`g-${group.key}`} className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
                {group.key === "local" ? `Local to ${countryName(viewer)}` : group.label}
                <span className="tabular"> · {grouped[group.key]!.length}</span>
              </h2>
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {grouped[group.key]!.map((opportunity) => <li key={opportunity.id} className="flex"><PublicCard o={toCardOpportunity(opportunity)} /></li>)}
              </ul>
            </section>
          ) : null)}
        </div>
      )}
    </div>
  );
}
