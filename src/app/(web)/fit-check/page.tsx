import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PublicCard } from "@/components/web/HubList";
import { FitCheckShare } from "@/components/web/FitCheckShare";
import { countryName, toCardOpportunity, type Opportunity } from "@/data";
import { NATIONALITY_OPTS, destinationsOf } from "@/data/global";
import { getRuntimeOpportunities } from "@/data/runtime";
import { fitCheckMatches, fitCheckQuery } from "@/lib/fit-check";
import type { SearchParamsLike } from "@/lib/search";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParamsLike> }): Promise<Metadata> {
  const { ready } = fitCheckQuery(await searchParams);
  return {
    title: "Scholarship Fit Check — Find funding worth reviewing",
    description: "Answer three quick questions and preview currently verified scholarship listings before creating a free Providia account.",
    alternates: { canonical: "/fit-check" },
    robots: ready ? { index: false, follow: true } : undefined,
  };
}

const levels = [
  { value: "secondary", label: "Secondary school" },
  { value: "undergraduate", label: "Undergraduate" },
  { value: "postgraduate", label: "Postgraduate" },
] as const;
const fields = [
  { value: "engineering", label: "Engineering" },
  { value: "medicine", label: "Medicine" },
  { value: "law", label: "Law" },
  { value: "business", label: "Business" },
  { value: "science", label: "Science" },
  { value: "computing", label: "Computing" },
  { value: "arts", label: "Arts" },
] as const;
const selectStyle = "mt-1 h-12 w-full rounded-md border border-line bg-bg px-3 text-[15px] text-ink focus:border-accent focus-visible:outline-none";
const labelStyle = "block text-[13px] font-semibold text-ink-2";

export default async function FitCheckPage({ searchParams }: { searchParams: Promise<SearchParamsLike> }) {
  const raw = await searchParams;
  const { query, ready } = fitCheckQuery(raw);
  const catalogue = await getRuntimeOpportunities();
  const matches = fitCheckMatches(catalogue, raw);
  const destinations = destinationsOf(catalogue.filter((o: Opportunity) => o.trust === "verified"));
  const shareValues = { nationality: query.nationality, level: query.level, field: query.field, study: query.study };
  return (
    <div className="mx-auto w-full max-w-[1060px] px-5 pb-20 pt-9 sm:pt-14">
      <header className="max-w-[780px]">
        <p className="text-[13px] font-semibold uppercase tracking-widest text-accent-soft-ink">Free scholarship tool</p>
        <h1 className="mt-3 text-[36px] font-bold leading-tight tracking-[-0.04em] sm:text-[52px]">Find funding worth your time.</h1>
        <p className="mt-4 max-w-[700px] text-[17px] leading-7 text-ink-2">
          Answer three quick questions to preview scholarships with recently verified sources, application dates and published eligibility criteria. No account needed to see results.
        </p>
      </header>
      <form method="GET" action="/fit-check" className="mt-8 rounded-xl border border-line bg-surface p-5 shadow-1 sm:p-7">
        <div className="grid gap-5 sm:grid-cols-3">
          <label className={labelStyle} htmlFor="fit-country">
            1. Your nationality
            <select required id="fit-country" name="nationality" defaultValue={query.nationality} className={selectStyle}>
              <option value="">Choose a country</option>
              {NATIONALITY_OPTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className={labelStyle} htmlFor="fit-level">
            2. Your education level
            <select required id="fit-level" name="level" defaultValue={query.level} className={selectStyle}>
              <option value="">Choose a level</option>
              {levels.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className={labelStyle} htmlFor="fit-field">
            3. Your field of study
            <select required id="fit-field" name="field" defaultValue={query.field} className={selectStyle}>
              <option value="">Choose a field</option>
              {fields.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        </div>
        <label className={labelStyle + " mt-5 max-w-[340px]"} htmlFor="fit-study">
          Preferred study destination (optional)
          <select id="fit-study" name="study" defaultValue={query.study} className={selectStyle}>
            <option value="">Anywhere in the world</option>
            {destinations.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Button type="submit" iconRight={<ArrowRight aria-hidden />}>Find my scholarships</Button>
          <span className="text-[13px] text-ink-3">No card or registration needed</span>
        </div>
      </form>

      {ready && (
        <section className="mt-10" aria-labelledby="fit-results">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div>
              <h2 id="fit-results" className="text-[26px] font-bold tracking-tight">Your potential scholarship matches</h2>
              <p className="mt-1 text-[14px] text-ink-3">
                {matches.length} verified listings matching {countryName(query.nationality)}, {query.level} and {query.field}.
              </p>
            </div>
            <FitCheckShare query={shareValues} completed count={matches.length} />
          </div>
          <div className="mt-5 rounded-lg border border-line bg-surface-2 p-4 text-[14px] text-ink-2">
            <ShieldCheck aria-hidden className="mr-2 inline size-4" />
            This is a preliminary shortlist, not proof of eligibility or a guarantee of an award. Always confirm the current terms and deadline on the official provider page.
          </div>
          {matches.length ? (
            <ul className="mt-6 grid gap-4 md:grid-cols-2">
              {matches.slice(0, 8).map((o) => <li key={o.id}><PublicCard o={toCardOpportunity(o)} /></li>)}
            </ul>
          ) : (
            <div role="status" className="mt-6 rounded-lg border border-line bg-surface p-6">
              <h3 className="text-[19px] font-semibold">No confidently verified matches in this shortlist</h3>
              <p className="mt-2 text-[14px] text-ink-2">Try another field or destination. We won&apos;t show an expired or weakly verified listing just to fill the results.</p>
              <Link href="/scholarships" className="mt-4 inline-block text-[14px] font-semibold text-accent-soft-ink underline">Browse the full opportunity catalogue</Link>
            </div>
          )}
          <div className="mt-8 rounded-xl border border-line bg-surface p-6">
            <h3 className="text-[22px] font-bold">Turn your shortlist into an application plan.</h3>
            <p className="mt-2 text-[15px] text-ink-2">Create a free account to save opportunities, prepare documents and track next steps. Providia can refine recommendations after you add your details.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button href="/signup">Save and track opportunities</Button>
              <Button href="/scholarships" variant="secondary">Explore all opportunities</Button>
            </div>
          </div>
        </section>
      )}
      {!ready && <p className="mt-5 text-[13px] text-ink-3">This tool uses public opportunity data and does not store your answers as a student profile.</p>}
    </div>
  );
}
