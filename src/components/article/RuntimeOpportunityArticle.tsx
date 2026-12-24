import Link from "next/link";
import { DeadlineChip } from "@/components/opportunity/DeadlineChip";
import { ScholarshipPageActions } from "@/components/article/ScholarshipPageActions";
import { OpportunityViewTracker } from "@/components/article/OpportunityViewTracker";
import { countryName, type Opportunity } from "@/data";
import { kindOfOpportunity, opportunityKindLabel, programmeCanonicalPath, taxonomyBySlug, taxonomyForKind } from "@/lib/search";

const fundingLabel: Record<Opportunity["funding"], string> = {
  full: "Full funding / support",
  partial: "Partial or conditional funding",
  stipend: "Stipend support",
  travel: "Travel support",
  non_monetary: "Non-monetary support",
  unknown: "Funding not confirmed",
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
}: {
  opportunity: Opportunity;
  related?: Opportunity[];
}) {
  const article = opportunity.article;
  const kind = kindOfOpportunity(opportunity);
  const kindLabel = opportunityKindLabel(kind);
  const taxonomy = taxonomyBySlug(taxonomyForKind(kind));
  const categoryHref = taxonomy ? `/${taxonomy.slug}` : "/opportunities";
  const categoryTitle = taxonomy?.title ?? "Opportunities";
  const label = opportunity.shortTitle || opportunity.title;
  const lastChecked = opportunity.lastVerified;
  const deadline = opportunity.deadline ? dateLabel(opportunity.deadline) : opportunity.rollingIntake ? "Rolling intake · no fixed deadline" : opportunity.deadlineUnconfirmed ? "Deadline not confirmed" : "Deadline not published";
  const sourceHost = (() => {
    try { return new URL(opportunity.officialUrl).hostname.replace(/^www[.]/, ""); }
    catch { return "Official programme source"; }
  })();
  const funding = opportunity.verification?.funding?.status;
  const confirmedRequirements = opportunity.requirements.filter((item) => item.status === "confirmed");
  const requirementsToCheck = opportunity.requirements.filter((item) => item.status === "verify");

  return (
    <article className="mx-auto max-w-[1080px] px-5 pb-14 pt-7 lg:px-10 lg:pt-12">
      <OpportunityViewTracker slug={opportunity.slug} />
      <nav aria-label="Breadcrumb" className="mb-5 text-[14px] text-ink-3">
        <Link href={categoryHref} className="hover:text-ink">{categoryTitle}</Link>
        {" / "}<span aria-current="page">{label}</span>
      </nav>

      <div className="relative mb-6 overflow-hidden rounded-2xl border border-line bg-[radial-gradient(circle_at_82%_20%,rgba(91,140,255,0.38),transparent_34%),linear-gradient(125deg,#101b36,#172b55_58%,#243f73)] p-6 text-white shadow-1 sm:p-8">
        <div aria-hidden="true" className="absolute -right-8 -top-12 size-48 rounded-full border border-white/15" />
        <div aria-hidden="true" className="absolute -bottom-20 right-24 size-56 rounded-full border border-white/10" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-[680px]">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-100">Providia · Official-source opportunity intelligence</p>
            <p className="mt-3 text-[22px] font-semibold leading-tight sm:text-[28px]">Make your next application a better-informed decision.</p>
            <p className="mt-2 max-w-[560px] text-[14px] leading-6 text-blue-100">Compare the official eligibility, funding terms, destination and application route before you commit your time.</p>
          </div>
          <div className="rounded-xl border border-white/20 bg-white/10 px-4 py-3 backdrop-blur">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-100">Record status</p>
            <p className="mt-1 text-[16px] font-bold">Official source checked</p>
          </div>
        </div>
      </div>

      <header className="flex flex-col gap-4 border-b border-line pb-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-accent-soft px-3 py-1 text-[12px] font-semibold text-accent-soft-ink">
            Official sources checked {dateLabel(lastChecked)}
          </span>
          <DeadlineChip deadline={opportunity.deadline} rollingIntake={opportunity.rollingIntake} deadlineUnconfirmed={opportunity.deadlineUnconfirmed} />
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
            <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Location / destination</dt>
            <dd className="mt-1 text-[16px] font-semibold text-ink">{opportunity.destinationNames?.length ? opportunity.destinationNames.join(", ") : countryName(opportunity.country)}</dd>
          </div>
          <div className="rounded-lg border border-line bg-surface p-4">
            <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Funding / support</dt>
            <dd className="mt-1 text-[16px] font-semibold text-ink">{fundingLabel[opportunity.funding]}</dd>
            {funding === "unconfirmed" || funding === "unchecked" ? (
              <dd className="mt-1 text-[12px] text-ink-3">Verify exact benefits with the provider</dd>
            ) : null}
          </div>
        </dl>

        <div className="rounded-xl border border-line bg-surface-2 p-5">
          <h2 className="mb-1 text-[18px] font-bold">Interested in this {kindLabel}?</h2>
          <p className="mb-4 text-[14px] leading-6 text-ink-2">
            Check your eligibility, understand the support on offer and prepare the steps the provider requires. Providia helps you get organised; the provider makes the final selection and placement decisions.
          </p>
          <ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} applicationUrl={opportunity.applicationUrl} title={opportunity.title} canonicalPath={programmeCanonicalPath(opportunity)} opportunityKind={kind} placement="hero" />
        </div>
      </header>

      <div className="mt-9 grid gap-9 lg:grid-cols-[minmax(0,1fr)_285px]">
        <div className="flex min-w-0 flex-col gap-9">
          <section aria-labelledby="eligibility">
            <h2 id="eligibility" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">
              Who can apply for {label}?
            </h2>
            {opportunity.eligibility.note ? (
              <div className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-line bg-surface p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-ink-3">Nationality / citizenship</p>
                    <p className="mt-2 text-[14px] font-semibold leading-6 text-ink">
                      {opportunity.eligibility.countries === "any"
                        ? "Open to all nationalities, subject to the other programme criteria"
                        : opportunity.eligibility.nationalities?.length
                          ? opportunity.eligibility.nationalities.map(countryName).join(", ")
                          : "The complete eligible-nationality list is not recorded"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-ink-3">Country of residence</p>
                    <p className="mt-2 text-[14px] font-semibold leading-6 text-ink">
                      {opportunity.eligibility.residencies?.length
                        ? opportunity.eligibility.residencies.map(countryName).join(", ")
                        : opportunity.eligibility.scope === "residency_restricted"
                          ? "Residence restrictions apply; check the full official country list"
                          : "No separate residence-country list is recorded in this source snapshot"}
                    </p>
                  </div>
                </div>
                {opportunity.eligibility.regions?.length ? (
                  <div className="rounded-xl border border-line bg-surface p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-ink-3">Regional conditions</p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] leading-6 text-ink-2">
                      {opportunity.eligibility.regions.map((region, index) => <li key={index}>{region}</li>)}
                    </ul>
                  </div>
                ) : null}
                <details className="rounded-xl border border-line bg-surface p-4">
                  <summary className="cursor-pointer text-[13px] font-semibold text-ink-2">Full eligibility wording and additional conditions</summary>
                  <p className="mt-3 whitespace-pre-wrap text-[14px] leading-6 text-ink-2">{opportunity.eligibility.note}</p>
                </details>
              </div>
            ) : article?.whoFor?.length ? (
              <ul className="list-disc space-y-2 pl-6 text-[16px] leading-7 text-ink-2">
                {article.whoFor.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            ) : (
              <p className="text-[16px] leading-7 text-ink-2">Review the provider&apos;s programme-specific eligibility, location and participation conditions before applying.</p>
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
            {opportunity.fundingComponents?.length ? (
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {opportunity.fundingComponents.map((item, index) => (
                  <li key={index} className="rounded-lg border border-line bg-surface p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">{item.component === "coverage" ? "Published coverage" : item.component.replaceAll("_", " ")}</p>
                    <p className="mt-1 text-[14px] font-semibold leading-5 text-ink">{item.value}</p>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="mt-3 text-[13px] leading-5 text-ink-3">
              Support and selection are determined by the provider. Confirm the published benefits, eligibility rules and conditions with the official source.
            </p>
          </section>

          <section aria-labelledby="application-steps">
            <h2 id="application-steps" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">
              How to apply for {label}
            </h2>
            <ol className="list-decimal space-y-3 pl-6 text-[16px] leading-7 text-ink-2">
              {(article?.howToApply?.length ? article.howToApply : [
                "Confirm the current eligibility and application status on the official programme page.",
                "Follow the provider's official application route and complete the steps it requests.",
                opportunity.deadline ? "Submit before the published deadline and check the applicable time zone." : "Check the official source for any cohort-specific dates; no fixed closing date is confirmed on this record.",
              ]).map((item, index) => <li key={index}>{item}</li>)}
            </ol>
            <div className="mt-5">
              <ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} applicationUrl={opportunity.applicationUrl} title={opportunity.title} canonicalPath={programmeCanonicalPath(opportunity)} opportunityKind={kind} placement="checklist" />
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
                The sources reviewed do not publish a separate supporting-document checklist.
                Follow the official application portal for any information or documents it requests.
                Do not assume academic transcripts, language tests or research proposals are required unless the provider says so.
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

          <section aria-labelledby="opportunity-questions">
            <h2 id="opportunity-questions" className="mb-4 text-[23px] font-bold tracking-[-0.02em]">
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
                <h3 className="font-semibold text-ink">Is selection guaranteed if I meet the criteria?</h3>
                <p className="mt-1 text-[15px] leading-6 text-ink-2">
                  No. The provider makes the final selection decision. Meeting published eligibility criteria does not guarantee an award, position or place.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-ink">Where should I submit my application?</h3>
                <p className="mt-1 text-[15px] leading-6 text-ink-2">
                  Use the official application button above or the programme information page. Providia does not accept submissions or charge to access provider links.
                </p>
              </div>
            </div>
          </section>
        </div>

        <aside className="h-fit space-y-5 lg:sticky lg:top-24">
          <div className="rounded-xl border border-line bg-surface p-5 shadow-1">
            <h2 className="text-[17px] font-bold">At a glance</h2>
            <dl className="mt-4 space-y-4 text-[14px]">
              <div><dt className="text-ink-3">Provider</dt><dd className="mt-1 font-semibold text-ink">{opportunity.provider || "See official programme source"}</dd></div>
              <div><dt className="text-ink-3">Deadline</dt><dd className="mt-1 font-semibold text-ink">{deadline}</dd></div>
              {opportunity.levels.length ? <div><dt className="text-ink-3">Academic levels</dt><dd className="mt-1 font-semibold text-ink">{opportunity.levels.join(", ")}</dd></div> : null}
              <div><dt className="text-ink-3">Fields</dt><dd className="mt-1 font-semibold text-ink">{opportunity.subjectTags?.length ? opportunity.subjectTags.join(", ") : opportunity.fields.join(", ")}</dd></div>
              <div><dt className="text-ink-3">Last checked</dt><dd className="mt-1 font-semibold text-ink">{dateLabel(opportunity.lastVerified)}</dd></div>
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
              <ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} applicationUrl={opportunity.applicationUrl} title={opportunity.title} canonicalPath={programmeCanonicalPath(opportunity)} opportunityKind={kind} placement="bottom" />
            </div>
          </div>
        </aside>
      </div>

      {related.length ? (
        <section aria-labelledby="related-opportunities" className="mt-12 border-t border-line pt-8">
          <h2 id="related-opportunities" className="mb-4 text-[23px] font-bold tracking-[-0.02em]">
            Other opportunities worth comparing
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <li key={item.id} className="rounded-lg border border-line bg-surface p-4">
                <Link href={programmeCanonicalPath(item)} className="text-[16px] font-semibold text-ink hover:text-accent-soft-ink">
                  {item.shortTitle || item.title}
                </Link>
                <p className="mt-2 text-[13px] leading-5 text-ink-3">
                  {item.destinationNames?.length ? item.destinationNames.join(", ") : countryName(item.country)} · {item.deadline ? `Deadline ${dateLabel(item.deadline)}` : item.rollingIntake ? "Rolling intake · no fixed deadline" : item.deadlineUnconfirmed ? "Deadline not confirmed" : "Deadline not published"}
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-5">
            <Link href="/opportunities" className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">All opportunities</Link>
            {["scholarship", "bursary", "award"].includes(kind) ? (
              <>
                <Link href="/scholarships/for/international-students" className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">International student scholarships</Link>
                <Link href="/scholarships/for/open-to-all-nationalities" className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">Open to all nationalities</Link>
                <Link href="/scholarships/for/fully-funded" className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">Fully funded awards</Link>
                <Link href="/scholarships/for/phd-funding" className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">PhD funding</Link>
              </>
            ) : null}
            {kind === "fellowship" ? <Link href="/fellowships" className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">Fellowships</Link> : null}
            {["grant", "research_opportunity"].includes(kind) ? <Link href="/grants" className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">Research grants</Link> : null}
            {kind === "training" ? <Link href="/learn" className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">Learning resources</Link> : null}
            {["internship", "job", "apprenticeship", "traineeship"].includes(kind) ? <Link href="/careers" className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">Career opportunities</Link> : null}
          </div>
        </section>
      ) : null}
    </article>
  );
}
