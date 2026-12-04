import Link from "next/link";
import { confirmedPlantHealthApplicationForm } from "@/data/collector-source-corrections";
import { DeadlineChip } from "@/components/opportunity/DeadlineChip";
import { SITE_URL } from "@/lib/config";
import { CanonicalScholarshipShare } from "./CanonicalScholarshipShare";
import { ScholarshipPageActions } from "@/components/article/ScholarshipPageActions";
import { countryName, type Opportunity } from "@/data";
import { programmeCanonicalPath } from "@/lib/search";

const fundingLabel: Record<Opportunity["funding"], string> = {
  full: "Full scholarships available",
  partial: "Partial or conditional funding",
  stipend: "Stipend support",
  travel: "Travel support",
};

function dateLabel(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Check the official call";
  return new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Indexable, original-source-led programme page for runtime catalogue entries.
 * Every programme receives its own facts, award eligibility, application plan and
 * related opportunities; generic programme copies or fake acceptance claims are avoided.
 */
export function RuntimeOpportunityArticle({
  opportunity,
  related = [],
  contentUpdated,
}: {
  opportunity: Opportunity;
  related?: Opportunity[];
  contentUpdated?: string;
}) {
  const article = opportunity.article;
  const officialForm = confirmedPlantHealthApplicationForm(opportunity.slug, opportunity.verification?.applicationPortal);
  const label = opportunity.shortTitle || opportunity.title;
  const deadline = dateLabel(opportunity.deadline);
  const funding = opportunity.verification?.funding?.status;
  const confirmedRequirements = opportunity.requirements.filter((item) => item.status === "confirmed");
  const requirementsToCheck = opportunity.requirements.filter((item) => item.status === "verify");

  return (
    <article className="mx-auto max-w-[1080px] px-5 pb-14 pt-7 lg:px-10 lg:pt-12">
      <nav aria-label="Breadcrumb" className="mb-5 text-[14px] text-ink-3">
        <Link href="/scholarships" className="hover:text-ink">Scholarships</Link>
        {" / "}<span aria-current="page">{label}</span>
      </nav>

      <header className="flex flex-col gap-4 border-b border-line pb-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-accent-soft px-3 py-1 text-[12px] font-semibold text-accent-soft-ink">
            Official sources checked {dateLabel(opportunity.lastVerified)}
          </span>
          {contentUpdated ? (
            <span className="rounded-full border border-line px-3 py-1 text-[12px] font-semibold text-ink-2">
              Content updated <time dateTime={contentUpdated}>{dateLabel(contentUpdated)}</time>
            </span>
          ) : null}
          {opportunity.deadline ? <DeadlineChip deadline={opportunity.deadline} /> : null}
        </div>
        <h1 className="max-w-[920px] text-[34px] font-[760] leading-[1.08] tracking-[-0.035em] lg:text-[50px]">
          {opportunity.title}
        </h1>
        <p className="max-w-[820px] text-[17px] leading-7 text-ink-2">
          {article?.dek || opportunity.summary}
        </p>
        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-line bg-surface p-4">
            <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Application deadline</dt>
            <dd className="mt-1 text-[16px] font-semibold text-ink">{deadline}</dd>
            {opportunity.deadlineNote ? <dd className="mt-1 text-[12px] text-ink-3">{opportunity.deadlineNote}</dd> : null}
          </div>
          <div className="rounded-lg border border-line bg-surface p-4">
            <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Study destination</dt>
            <dd className="mt-1 text-[16px] font-semibold text-ink">{countryName(opportunity.country)}</dd>
          </div>
          <div className="rounded-lg border border-line bg-surface p-4">
            <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Funding opportunity</dt>
            <dd className="mt-1 text-[16px] font-semibold text-ink">{!opportunity.amountText && (funding === "unconfirmed" || funding === "unchecked") ? "Funding details not confirmed" : fundingLabel[opportunity.funding]}</dd>
            {funding === "unconfirmed" || funding === "unchecked" ? (
              <dd className="mt-1 text-[12px] text-ink-3">Verify exact benefits with the provider</dd>
            ) : null}
          </div>
        </dl>

        <div className="rounded-xl border border-line bg-surface-2 p-5">
          <h2 className="mb-1 text-[18px] font-bold">Interested in this scholarship?</h2>
          <p className="mb-4 text-[14px] leading-6 text-ink-2">
            Check your eligibility, collect your documents and plan around the deadline. Providia helps you get organised; the provider decides who receives funding.
          </p>
          <ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} placement="hero" />
          <CanonicalScholarshipShare url={new URL(programmeCanonicalPath(opportunity), SITE_URL).href} />
        </div>
      </header>

      <div className="mt-9 grid gap-9 lg:grid-cols-[minmax(0,1fr)_285px]">
        <div className="flex min-w-0 flex-col gap-9">
          <section aria-labelledby="eligibility">
            <h2 id="eligibility" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">
              Who can apply for {label}?
            </h2>
            {article?.whoFor?.length ? (
              <ul className="list-disc space-y-2 pl-6 text-[16px] leading-7 text-ink-2">
                {article.whoFor.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            ) : (
              <p className="text-[16px] leading-7 text-ink-2">
                {opportunity.eligibility.note || "Review the official provider's academic and nationality conditions before applying."}
              </p>
            )}
            <p className="mt-3 text-[13px] leading-5 text-ink-3">
              Eligibility is programme-specific. Country of study does not automatically establish citizenship eligibility.
            </p>
          </section>

          <section aria-labelledby="award">
            <h2 id="award" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">
              What does {label} cover?
            </h2>
            <p className="text-[16px] leading-7 text-ink-2">
              {article?.whatYouGet || opportunity.amountText || "Check the current funding conditions on the official page."}
            </p>
            <p className="mt-3 text-[13px] leading-5 text-ink-3">
              Funding is competitive. Admission to a course does not guarantee a scholarship, and individual award terms can vary.
            </p>
          </section>

          <section aria-labelledby="application-steps">
            <h2 id="application-steps" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">
              How to apply for {label}
            </h2>
            <ol className="list-decimal space-y-3 pl-6 text-[16px] leading-7 text-ink-2">
              {(article?.howToApply?.length ? article.howToApply : [
                "Confirm the current award and academic requirements on the official scholarship page.",
                "Prepare the documents requested by the provider.",
                "Submit through the official provider's application channel before the deadline.",
              ]).map((item, index) => <li key={index}>{item}</li>)}
            </ol>
            {officialForm ? (
              <p className="mt-4 text-[15px] leading-6">
                <a href={officialForm} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">
                  Open the official PlantHealth application form
                </a>
                {" "}The consortium may require a separate application account.
              </p>
            ) : null}
            <div className="mt-5">
              <ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} placement="checklist" />
            </div>
          </section>

          {confirmedRequirements.length || requirementsToCheck.length ? (
            <section aria-labelledby="required-docs">
              <h2 id="required-docs" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">
                Documents and preparation checklist
              </h2>
              <ul className="space-y-3">
                {confirmedRequirements.map((req, index) => (
                  <li key={"confirmed-" + index} className="flex gap-3 text-[15px] leading-6 text-ink-2">
                    <span aria-hidden="true" className="text-accent-soft-ink">✓</span>
                    <span>{req.label}</span>
                  </li>
                ))}
                {requirementsToCheck.map((req, index) => (
                  <li key={"verify-" + index} className="text-[15px] leading-6 text-ink-2">
                    <span className="font-semibold">Check with provider:</span> {req.label}
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section aria-labelledby="documents">
              <h2 id="documents" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">
                What documents should you prepare?
              </h2>
              <p className="text-[16px] leading-7 text-ink-2">
                The programme record does not contain a fully confirmed document list.
                Review the official application for the exact transcript, reference, language,
                identification and research-proposal requirements before uploading anything.
              </p>
            </section>
          )}

          {article?.insight?.commonMistake || article?.tips ? (
            <section aria-labelledby="application-notes">
              <h2 id="application-notes" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">
                Application advice and mistakes to avoid
              </h2>
              {article?.insight?.commonMistake ? (
                <p className="mb-3 text-[16px] leading-7 text-ink-2">
                  <strong>Common mistake:</strong> {article.insight.commonMistake}
                </p>
              ) : null}
              {article?.tips ? <p className="text-[16px] leading-7 text-ink-2">{article.tips}</p> : null}
              {article?.insight?.typicalTimeline ? (
                <p className="mt-3 text-[15px] leading-6 text-ink-3">
                  <strong>Timeline:</strong> {article.insight.typicalTimeline}
                </p>
              ) : null}
            </section>
          ) : null}

          <section aria-labelledby="scholarship-questions">
            <h2 id="scholarship-questions" className="mb-4 text-[23px] font-bold tracking-[-0.02em]">
              Questions about {label}
            </h2>
            <div className="space-y-5">
              <div>
                <h3 className="font-semibold text-ink">When is the application deadline?</h3>
                <p className="mt-1 text-[15px] leading-6 text-ink-2">
                  The listed deadline is {deadline}{opportunity.deadlineNote ? " (" + opportunity.deadlineNote + ")" : ""}. Check the official page for the applicable time zone and any later changes.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-ink">Is the award guaranteed if I am admitted?</h3>
                <p className="mt-1 text-[15px] leading-6 text-ink-2">
                  No. Scholarship funding is decided by the provider and may be subject to separate selection or budget limits.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-ink">Where should I submit my application?</h3>
                <p className="mt-1 text-[15px] leading-6 text-ink-2">
                  Use the official {opportunity.provider} application channel, linked above. Providia does not accept submissions or charge to access the provider link.
                </p>
              </div>
            </div>
          </section>
        </div>

        <aside className="h-fit space-y-5 lg:sticky lg:top-24">
          <div className="rounded-xl border border-line bg-surface p-5 shadow-1">
            <h2 className="text-[17px] font-bold">At a glance</h2>
            <dl className="mt-4 space-y-4 text-[14px]">
              <div><dt className="text-ink-3">Provider</dt><dd className="mt-1 font-semibold text-ink">{opportunity.provider}</dd></div>
              <div><dt className="text-ink-3">Deadline</dt><dd className="mt-1 font-semibold text-ink">{deadline}</dd></div>
              <div><dt className="text-ink-3">Levels</dt><dd className="mt-1 font-semibold text-ink">{opportunity.levels.join(", ")}</dd></div>
              <div><dt className="text-ink-3">Fields</dt><dd className="mt-1 font-semibold text-ink">{opportunity.fields.join(", ")}</dd></div>
              <div><dt className="text-ink-3">Source check date</dt><dd className="mt-1 font-semibold text-ink">{dateLabel(opportunity.lastVerified)}</dd></div>
            </dl>
            <p className="mt-5 text-[12px] leading-5 text-ink-3">
              Providia summarizes published official sources. The provider&apos;s current rules always take precedence.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface-2 p-5">
            <h2 className="text-[16px] font-semibold">Preparing more than one application?</h2>
            <p className="mt-2 text-[14px] leading-6 text-ink-2">
              Compare deadlines and get organised in one free workspace.
            </p>
            <div className="mt-3">
              <ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} placement="bottom" />
            </div>
          </div>
        </aside>
      </div>

      {related.length ? (
        <section aria-labelledby="related-scholarships" className="mt-12 border-t border-line pt-8">
          <h2 id="related-scholarships" className="mb-4 text-[23px] font-bold tracking-[-0.02em]">
            Other open scholarships worth comparing
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <li key={item.id} className="rounded-lg border border-line bg-surface p-4">
                <Link href={programmeCanonicalPath(item)} className="text-[16px] font-semibold text-ink hover:text-accent-soft-ink">
                  {item.shortTitle || item.title}
                </Link>
                <p className="mt-2 text-[13px] leading-5 text-ink-3">
                  {countryName(item.country)} · Deadline {dateLabel(item.deadline)}
                </p>
              </li>
            ))}
          </ul>
          <Link href="/scholarships" className="mt-5 inline-block text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">
            Compare all current scholarships
          </Link>
        </section>
      ) : null}
    </article>
  );
}
