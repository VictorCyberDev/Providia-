import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { SearchX } from "lucide-react";
import { StateView } from "@/components/ui/States";
import { Button } from "@/components/ui/Button";
import { AdSlot } from "@/components/web/AdSlot";
import { PublicCard } from "@/components/web/HubList";
import { BROWSE_COUNTRIES, countrySlug } from "@/components/web/countries";
import { countryName, getOpportunities, regionFor, type Opportunity } from "@/data";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { TOPICS, cycle } from "@/components/web/topics";
import { NATIONALITY_OPTS, destinationsOf, openToNationality } from "@/data/global";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ nationality?: string; study?: string }> }): Promise<Metadata> {
  const { nationality = "", study = "" } = await searchParams;
  const nat = /^[A-Z]{2}$/.test(nationality) ? nationality : "";
  const dest = /^[A-Z]{2}$/.test(study) ? study : "";
  const who = nat ? `${countryName(nat)} Students` : "International Students";
  const where = dest ? ` in ${countryName(dest)}` : " Abroad";
  return {
    title: `Scholarships${where} for ${who} ${cycle()} (Fully Funded and Open Now)`,
    description: `Open scholarships${where.toLowerCase().replace(" abroad", " in the UK, USA, Canada, Europe, Asia and Africa")} for ${who.toLowerCase()}, with deadlines, eligibility and funding checked against official pages every day.`,
    alternates: { canonical: nat || dest ? `/scholarships?${new URLSearchParams({ ...(nat ? { nationality: nat } : {}), ...(dest ? { study: dest } : {}) })}` : "/scholarships" },
  };
}

const GROUPS = [
  { key: "local", label: "Local" },
  { key: "africa", label: "Africa" },
  { key: "global", label: "Global" },
] as const;

/**
 * All public listings grouped Local / Africa / Global. "Local" = the viewer's country
 * from the pv_country cookie (never the IP), defaulting to Nigeria when unknown.
 */
export default async function ScholarshipsHub({ searchParams }: { searchParams: Promise<{ q?: string; nationality?: string; study?: string }> }) {
  const { q = "", nationality = "", study = "" } = await searchParams;
  const nat = /^[A-Z]{2}$/.test(nationality) ? nationality : "";
  const dest = /^[A-Z]{2}$/.test(study) ? study : "";
  const jar = await cookies();
  const cookieCountry = jar.get("pv_country")?.value;
  const viewer = cookieCountry && /^[A-Z]{2}$/.test(cookieCountry) ? cookieCountry : "NG";
  const needle = q.trim().toLowerCase();

  const allOpen = getOpportunities().filter((o) => o.trust !== "warning" && daysLeft(o.deadline) >= 0);
  const destinations = destinationsOf(allOpen);
  const open = allOpen
    .filter((o) => openToNationality(o, nat) && (!dest || o.country === dest))
    .filter((o) => !needle || `${o.title} ${o.summary} ${o.provider} ${countryName(o.country)}`.toLowerCase().includes(needle))
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
  const grouped: Record<string, Opportunity[]> = { local: [], africa: [], global: [] };
  open.forEach((o) => grouped[regionFor(o, viewer)]!.push(o));

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-6 lg:px-10 lg:pt-12">
      <header className="mb-8 flex flex-col gap-2.5">
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">
          {needle ? `Results for “${q.trim()}”` : dest || nat ? `Scholarships${dest ? ` in ${countryName(dest)}` : ""}${nat ? ` for ${countryName(nat)} citizens` : ""}` : "Scholarships"}
        </h1>
        <p className="text-[15px] text-ink-3">
          <span className="tabular">{open.length}</span> open · local to {countryName(viewer)} first{cookieCountry ? "" : " (we couldn’t detect your country, so we’re showing Nigeria)"}
        </p>
        <form action="/scholarships" role="search" className="mt-2 flex max-w-[860px] flex-wrap gap-2">
          <label htmlFor="hub-q" className="sr-only">
            Search scholarships
          </label>
          <input
            id="hub-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Search by name, subject or country"
            className="h-[54px] min-w-[220px] flex-1 rounded-md border-[1.5px] border-line bg-surface px-4 text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-none"
          />
          <label htmlFor="hub-nat" className="sr-only">
            Your nationality
          </label>
          <select id="hub-nat" name="nationality" defaultValue={nat} className="h-[54px] min-w-0 rounded-md border-[1.5px] border-line bg-surface px-3 text-[15px] text-ink focus:border-accent focus-visible:outline-none">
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
          <select id="hub-study" name="study" defaultValue={dest} className="h-[54px] min-w-0 rounded-md border-[1.5px] border-line bg-surface px-3 text-[15px] text-ink focus:border-accent focus-visible:outline-none">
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
        </form>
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
        <StateView
          icon={<SearchX aria-hidden />}
          title="Nothing matches that yet"
          body="Try a shorter word, like “engineering” or a country name."
          action={
            <Button href="/scholarships" variant="secondary" size="md">
              Clear search
            </Button>
          }
        />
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
                      <PublicCard o={o} />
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
          Check a scholarship
        </Link>{" "}
        if something looks off.
      </p>
    </div>
  );
}
