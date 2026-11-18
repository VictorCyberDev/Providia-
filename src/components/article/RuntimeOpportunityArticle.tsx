import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { DeadlineChip } from "@/components/opportunity/DeadlineChip";
import { countryName, type Opportunity } from "@/data";

const fundingLabel: Record<Opportunity["funding"], string> = {
  full: "Fully funded",
  partial: "Partial funding",
  stipend: "Stipend",
  travel: "Travel support",
};

/** Server-rendered article fallback for collector records that do not exist in the editorial build. */
export function RuntimeOpportunityArticle({ opportunity }: { opportunity: Opportunity }) {
  const article = opportunity.article;
  return (
    <article className="mx-auto max-w-[920px] px-5 pb-14 pt-7 lg:px-10 lg:pt-12">
      <nav aria-label="Breadcrumb" className="mb-5 text-[14px] text-ink-3">
        <Link href="/scholarships" className="hover:text-ink">Scholarships</Link>
        {" / "}<span aria-current="page">{opportunity.shortTitle || opportunity.title}</span>
      </nav>

      <header className="flex flex-col gap-4 border-b border-line pb-7">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-accent-soft px-3 py-1 text-[12px] font-semibold text-accent-soft-ink">Checked {opportunity.lastVerified}</span>
          {opportunity.deadline ? <DeadlineChip deadline={opportunity.deadline} /> : null}
        </div>
        <h1 className="text-[36px] font-[760] leading-[1.05] tracking-[-0.04em] lg:text-[54px]">{opportunity.title}</h1>
        <p className="max-w-[760px] text-[18px] leading-7 text-ink-2">{article?.dek || opportunity.summary}</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-[14px] text-ink-3">
          <span>{opportunity.provider}</span>
          <span>{countryName(opportunity.country)}</span>
          <span>{fundingLabel[opportunity.funding]}</span>
          {opportunity.amountText ? <span>{opportunity.amountText}</span> : null}
        </div>
        <div>
          <a href={opportunity.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-md bg-accent px-5 text-[15px] font-semibold text-white shadow-1 hover:opacity-95">
            Open official page <ExternalLink aria-hidden className="size-4" />
          </a>
        </div>
      </header>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_280px]">
        <div className="flex flex-col gap-8">
          {article?.whoFor?.length ? (
            <section>
              <h2 className="mb-3 text-[24px] font-bold tracking-[-0.02em]">Who this is for</h2>
              <ul className="list-disc space-y-2 pl-6 text-[16px] leading-7 text-ink-2">
                {article.whoFor.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </section>
          ) : null}

          <section>
            <h2 className="mb-3 text-[24px] font-bold tracking-[-0.02em]">What you get</h2>
            <p className="text-[16px] leading-7 text-ink-2">{article?.whatYouGet || opportunity.amountText || "See the official page for the current funding package."}</p>
          </section>

          {article?.howToApply?.length ? (
            <section>
              <h2 className="mb-3 text-[24px] font-bold tracking-[-0.02em]">How to apply</h2>
              <ol className="list-decimal space-y-2 pl-6 text-[16px] leading-7 text-ink-2">
                {article.howToApply.map((item) => <li key={item}>{item}</li>)}
              </ol>
            </section>
          ) : null}

          {article?.tips ? (
            <section>
              <h2 className="mb-3 text-[24px] font-bold tracking-[-0.02em]">Application notes</h2>
              <p className="text-[16px] leading-7 text-ink-2">{article.tips}</p>
            </section>
          ) : null}
        </div>

        <aside className="h-fit rounded-xl border border-line bg-surface p-5 shadow-1">
          <h2 className="text-[17px] font-bold">At a glance</h2>
          <dl className="mt-4 space-y-4 text-[14px]">
            <div><dt className="text-ink-3">Deadline</dt><dd className="mt-1 font-semibold text-ink">{opportunity.deadline || "Check official page"}</dd></div>
            <div><dt className="text-ink-3">Levels</dt><dd className="mt-1 font-semibold text-ink">{opportunity.levels.join(", ") || "See official page"}</dd></div>
            <div><dt className="text-ink-3">Fields</dt><dd className="mt-1 font-semibold text-ink">{opportunity.fields.join(", ")}</dd></div>
            <div>
              <dt className="text-ink-3">Last checked</dt>
              <dd className="mt-1 font-semibold text-ink">{opportunity.lastVerified}</dd>
            </div>
          </dl>
          <p className="mt-5 text-[12px] leading-5 text-ink-3">Providia summarizes the official source. The provider’s own page remains authoritative if anything changes.</p>
        </aside>
      </div>
    </article>
  );
}
