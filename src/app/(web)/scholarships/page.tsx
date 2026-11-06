import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { SearchX, SlidersHorizontal, X } from "lucide-react";
import { StateView } from "@/components/ui/States";
import { Button } from "@/components/ui/Button";
import { AdSlot } from "@/components/web/AdSlot";
import { DiscoveryAcquisition } from "@/components/web/DiscoveryAcquisition";
import { PublicCard } from "@/components/web/HubList";
import { BROWSE_COUNTRIES, countrySlug } from "@/components/web/countries";
import { countryName, regionFor, toCardOpportunity, type Opportunity } from "@/data";
import { getRuntimeOpportunities } from "@/data/runtime";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { TOPICS, cycle } from "@/components/web/topics";
import { NATIONALITY_OPTS, destinationsOf } from "@/data/global";
import { normalizeSearchQuery, searchIndexability, searchOpportunities, type SearchParamsLike } from "@/lib/search";
import { JsonLd } from "@/components/web/JsonLd";
import { collectionPageLd } from "@/lib/jsonld";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParamsLike> }): Promise<Metadata> {
  const raw = await searchParams;
  const { q, nationality: nat, study: dest } = normalizeSearchQuery(raw);
  const indexability = searchIndexability(raw);
  const who = nat ? `${countryName(nat)} Students` : "International Students";
  const where = dest ? ` in ${countryName(dest)}` : " Abroad";
  return {
    title: q ? `Scholarship search results for “${q}”` : `Scholarships${where} for ${who} ${cycle()} (Fully Funded and Open Now)`,
    description: q
      ? `Search Providia's current scholarship and funding opportunities for ${q}.`
      : `Open scholarships${where.toLowerCase().replace(" abroad", " in the UK, USA, Canada, Europe, Asia and Africa")} for ${who.toLowerCase()}, with deadlines, eligibility and funding checked against official pages, with the date each was last checked.`,
    alternates: { canonical: indexability.canonical },
    robots: indexability.index ? undefined : { index: false, follow: indexability.follow },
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

/**
 * All public listings grouped Local / Africa / Global. "Local" = the viewer's country
 * from the pv_country cookie (never the IP), with no assumed country when unknown.
 * Runtime catalogue rows are searched with exactly the same deterministic M5 facets and ranking.
 */
export default async function ScholarshipsHub({ searchParams }: { searchParams: Promise<SearchParamsLike> }) {
  const raw = await searchParams;
  const query = normalizeSearchQuery(raw);
  const { q, nationality: nat, study: dest, level, field, funding, kind } = query;
  const jar = await cookies();
  const cookieCountry = jar.get("pv_country")?.value;
  const viewer = cookieCountry && /^[A-Z]{2}$/.test(cookieCountry) ? cookieCountry : "";
  const needle = q.trim().toLowerCase();
  const catalogue = await getRuntimeOpportunities();

  const allOpen = catalogue.filter((o) => o.trust !== "warning" && daysLeft(o.deadline) >= 0);
  const destinations = destinationsOf(allOpen);
  const searchResult = searchOpportunities(catalogue, raw);
  const open = searchResult.items;
  const grouped: Record<string, Opportunity[]> = { local: [], africa: [], global: [] };
  open.forEach((o) => grouped[regionFor(o, viewer)]!.push(o));

  const selected = { q, nationality: nat, study: dest, level, field, funding, kind };
  const hrefWithout = (omit: keyof typeof selected) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(selected)) if (key !== omit && value) params.set(key, value);
    const search = params.toString();
    return search ? `/scholarships?${search}` : "/scholarships";
  };
  const activeFilters = [
    q ? { key: "q" as const, label: `Search: ${q}` } : null,
    nat ? { key: "nationality" as const, label: `Nationality: ${countryName(nat)}` } : null,
    dest ? { key: "study" as const, label: `Destination: ${countryName(dest)}` } : null,
    level ? { key: "level" as const, label: labelFrom(LEVEL_OPTIONS, level) } : null,
    field ? { key: "field" as const, label: labelFrom(FIELD_OPTIONS, field) } : null,
    funding ? { key: "funding" as const, label: labelFrom(FUNDING_OPTIONS, funding) } : null,
    kind ? { key: "kind" as const, label: labelFrom(KIND_OPTIONS, kind) } : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));
  const advancedActive = Boolean(level || field || funding || kind);
  const heading = needle ? `Results for “${q.trim()}”` : dest || nat ? `Scholarships${dest ? ` in ${countryName(dest)}` : ""}${nat ? ` for ${countryName(nat)} citizens` : ""}` : "Scholarships";

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-6 lg:px-10 lg:pt-12">
      <JsonLd
        data={collectionPageLd({
          path: searchIndexability(raw).canonical,
          name: heading,
          description: "Open scholarships and funding opportunities with deadlines and official sources.",
          items: open,
        })}
      />
      <header className="mb-8 flex flex-col gap-2.5">
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">
          {heading}
        </h1>
        <p className="text-[15px] text-ink-3">
          <span className="tabular">{open.length}</span> open · {query.sort === "relevance" ? "best text matches first" : "nearest deadlines first"} · {viewer ? `local to ${countryName(viewer)} first` : "showing opportunities open worldwide (choose a country to see local ones first)"}
        </p>

        <form action="/scholarships" role="search" className="mt-2 max-w-[960px] rounded-xl border border-line bg-surface p-3 shadow-[0_1px_3px_rgb(13_19_16/0.05)] sm:p-4">
          <div className="flex flex-wrap gap-2">
            <label htmlFor="hub-q" className="sr-only">
              Search scholarships
            </label>
            <input
              id="hub-q"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Search by name, subject or country"
              className="h-[54px] min-w-[220px] flex-1 rounded-md border-[1.5px] border-line bg-bg px-4 text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-none"
            />
            <label htmlFor="hub-nat" className="sr-only">
              Your nationality
            </label>
            <select id="hub-nat" name="nationality" defaultValue={nat} className="h-[54px] min-w-0 rounded-md border-[1.5px] border-line bg-bg px-3 text-[15px] text-ink focus:border-accent focus-visible:outline-none">
              <option value="">Any nationality</option>
              {NATIONALITY_OPTS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <label htmlFor="hub-study" className="sr-only">
              Study in
            </label>
            <select id="hub-study" name="study" defaultValue={dest} className="h-[54px] min-w-0 rounded-md border-[1.5px] border-line bg-bg px-3 text-[15px] text-ink focus:border-accent focus-visible:outline-none">
              <option value="">Study anywhere</option>
              {destinations.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label} ({o.n})
                </option>
              ))}
            </select>
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </div>

          <details className="mt-3 border-t border-line pt-3" open={advancedActive}>
            <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-full px-2 text-[14px] font-semibold text-ink-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
              <SlidersHorizontal aria-hidden className="size-4" />
              More filters
              {advancedActive ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[12px] text-accent-soft-ink">Active</span> : null}
            </summary>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-3" htmlFor="hub-level">
                Study level
                <select id="hub-level" name="level" defaultValue={level} className="h-11 rounded-md border border-line bg-bg px-3 text-[14px] font-normal text-ink focus:border-accent focus-visible:outline-none">
                  <option value="">Any level</option>
                  {LEVEL_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-3" htmlFor="hub-field">
                Field
                <select id="hub-field" name="field" defaultValue={field} className="h-11 rounded-md border border-line bg-bg px-3 text-[14px] font-normal text-ink focus:border-accent focus-visible:outline-none">
                  <option value="">Any field</option>
                  {FIELD_OPTIONS.filter((option) => option.value !== "any").map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-3" htmlFor="hub-funding">
                Funding
                <select id="hub-funding" name="funding" defaultValue={funding} className="h-11 rounded-md border border-line bg-bg px-3 text-[14px] font-normal text-ink focus:border-accent focus-visible:outline-none">
                  <option value="">Any funding</option>
                  {FUNDING_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-3" htmlFor="hub-kind">
                Opportunity type
                <select id="hub-kind" name="kind" defaultValue={kind} className="h-11 rounded-md border border-line bg-bg px-3 text-[14px] font-normal text-ink focus:border-accent focus-visible:outline-none">
                  <option value="">Any type</option>
                  {KIND_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
            </div>
          </details>
        </form>

        {activeFilters.length ? (
          <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
            <span className="text-[13px] font-semibold text-ink-3">Active</span>
            {activeFilters.map((item) => (
              <Link key={item.key} href={hrefWithout(item.key)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[13px] font-semibold text-ink-2 hover:text-ink" aria-label={`Remove ${item.label}`}>
                {item.label}
                <X aria-hidden className="size-3.5" />
              </Link>
            ))}
            <Link href="/scholarships" className="inline-flex min-h-9 items-center px-2 text-[13px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">
              Clear all
            </Link>
          </div>
        ) : null}

        <div className="mt-1 flex flex-wrap items-center gap-2">
          <DiscoveryAcquisition />
          <Link href="/fit-check" className="inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-4 text-[14px] font-semibold text-accent-soft-ink hover:bg-surface-2">Try the free Scholarship Fit Check</Link>
          <span className="text-[13px] text-ink-3">Sharing preserves this discovery view and does not change ranking.</span>
        </div>

        <nav aria-label="Scholarship lists" className="mt-3">
          <ul className="flex flex-wrap gap-2">
            {TOPICS.slice(0, 8).map((t) => (
              <li key={t.slug}>
                <Link href={`/scholarships/for/${t.slug}`} className="inline-flex min-h-9 items-center rounded-full bg-surface px-3.5 text-[14px] font-medium text-ink-2 shadow-1 hover:text-ink">
                  {t.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      {open.length === 0 ? (
        <div className="flex flex-col gap-6">
          <StateView
            icon={<SearchX aria-hidden />}
            title="Nothing matches that yet"
            body="Try removing one filter, using a shorter search, or browse a curated opportunity type below."
            action={
              <Button href="/scholarships" variant="secondary" size="md">
                Clear all filters
              </Button>
            }
          />
          <nav aria-label="Explore other funding" className="mx-auto w-full max-w-[760px] rounded-xl border border-line bg-surface p-5">
            <p className="mb-3 text-[14px] font-semibold text-ink">Explore another route</p>
            <ul className="flex flex-wrap gap-2">
              {[
                ["/opportunities", "All opportunities"],
                ["/fellowships", "Fellowships"],
                ["/grants", "Grants"],
                ["/competitions", "Competitions"],
                ["/scholarships/for/fully-funded", "Fully funded"],
              ].map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="inline-flex min-h-10 items-center rounded-full bg-surface-2 px-4 text-[14px] font-semibold text-ink-2 hover:text-ink">{label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      ) : (
        <div className="flex flex-col gap-10">
          {GROUPS.map((g, i) =>
            grouped[g.key]!.length ? (
              <section key={g.key} aria-labelledby={`g-${g.key}`} className="flex flex-col gap-3.5">
                <h2 id={`g-${g.key}`} className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
                  {g.key === "local" ? `Local to ${countryName(viewer)}` : g.label}
                  <span className="tabular"> · {grouped[g.key]!.length}</span>
                </h2>
                <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {grouped[g.key]!.map((o) => (
                    <li key={o.id} className="flex">
                      <PublicCard o={toCardOpportunity(o)} />
                    </li>
                  ))}
                </ul>
                {i === 0 && <AdSlot height={90} className="mt-4" />}
              </section>
            ) : null,
          )}
        </div>
      )}

      <section id="countries" aria-labelledby="countries-h" className="mt-12 scroll-mt-24">
        <h2 id="countries-h" className="mb-4 text-[22px] font-bold tracking-[-0.02em]">
          Browse by country
        </h2>
        <ul className="flex flex-wrap gap-2.5">
          {BROWSE_COUNTRIES.map((c) => (
            <li key={c}>
              <Link href={`/scholarships/${countrySlug(c)}`} className="inline-flex h-11 items-center rounded-full bg-surface px-[18px] text-[15px] font-semibold text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)] hover:text-ink">
                {countryName(c)}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <p className="mt-8 text-[14px] text-ink-3">
        We leave out listings that show scam signs.{" "}
        <Link href="/check" className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">
          Check an opportunity
        </Link>{" "}
        if something looks off.
      </p>
    </div>
  );
}
