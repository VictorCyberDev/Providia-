import Link from "next/link";
import type { Opportunity } from "@/data";
import { countryName } from "@/data";
import { DeadlineChip } from "@/components/opportunity/DeadlineChip";
import { TrustBadge } from "@/components/opportunity/TrustBadge";

/**
 * Server-rendered fallback for opportunities that exist only in the runtime catalogue.
 * Editorial opportunities keep the richer ArticleView; collected-only rows still get a complete,
 * crawlable, usable page without being baked into the client bundle.
 */
export function RuntimeOpportunityView({ opportunity: o }: { opportunity: Opportunity }) {
  return (
    <main className="mx-auto w-full max-w-[1000px] px-5 pb-20 pt-6 sm:px-6 lg:px-10 lg:pt-12">
      <nav aria-label="Breadcrumb" className="mb-6 text-[14px] text-ink-3">
        <Link href="/scholarships" className="hover:text-ink">Scholarships</Link> / <span aria-current="page">{o.shortTitle}</span>
      </nav>

      <article className="flex flex-col gap-8">
        <header className="flex flex-col gap-4 border-b border-line pb-8">
          <div className="flex flex-wrap items-center gap-2">
            <TrustBadge trust={o.trust} lastVerified={o.lastVerified} />
            <DeadlineChip deadline={o.deadline} />
          </div>
          <h1 className="max-w-[900px] text-[38px] font-[760] leading-[43px] tracking-[-0.04em] text-ink lg:text-[58px] lg:leading-[62px]">{o.title}</h1>
          <p className="max-w-[820px] text-[19px] leading-[29px] text-ink-2 lg:text-[22px] lg:leading-[33px]">{o.summary}</p>
          <p className="text-[14px] text-ink-3">{o.provider}{o.country !== "XX" ? ` · ${countryName(o.country)}` : ""} · Last checked {o.lastVerified}</p>
        </header>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Fact label="Funding" value={o.amountText || o.funding} />
          <Fact label="Levels" value={o.levels.join(", ")} />
          <Fact label="Fields" value={o.fields.join(", ")} />
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-[24px] font-bold tracking-[-0.02em]">Who can apply</h2>
          <p className="text-[16px] leading-7 text-ink-2">{o.eligibility.note || (o.eligibility.countries === "any" ? "Applicants from any eligible country stated on the official page." : `Eligible countries: ${o.eligibility.countries.join(", ")}.`)}</p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-[24px] font-bold tracking-[-0.02em]">Requirements</h2>
          {o.requirements.length ? (
            <ul className="list-disc space-y-2 pl-6 text-[16px] leading-7 text-ink-2">
              {o.requirements.map((requirement, index) => <li key={`${requirement.doc}-${index}`}>{requirement.label}{requirement.status === "verify" ? " — confirm on the official page" : ""}</li>)}
            </ul>
          ) : <p className="text-[16px] leading-7 text-ink-2">Requirements have not been fully confirmed yet. Use the official page below.</p>}
        </section>

        {o.article ? (
          <>
            <section className="flex flex-col gap-3"><h2 className="text-[24px] font-bold tracking-[-0.02em]">What you get</h2><p className="text-[16px] leading-7 text-ink-2">{o.article.whatYouGet}</p></section>
            <section className="flex flex-col gap-3"><h2 className="text-[24px] font-bold tracking-[-0.02em]">How to apply</h2><ol className="list-decimal space-y-2 pl-6 text-[16px] leading-7 text-ink-2">{o.article.howToApply.map((step) => <li key={step}>{step}</li>)}</ol></section>
          </>
        ) : null}

        <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="text-[20px] font-bold">Official source</h2>
          <p className="mt-2 text-[14px] leading-6 text-ink-3">Providia checks collected listings against the provider’s official page. Confirm final eligibility, deadline and application instructions before submitting.</p>
          <a href={o.officialUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-[15px] font-semibold text-bg">Open official page</a>
        </section>
      </article>
    </main>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-surface p-4"><p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">{label}</p><p className="mt-1 text-[16px] font-semibold text-ink">{value}</p></div>;
}
