import Link from "next/link";
import { DeadlineChip } from "@/components/opportunity/DeadlineChip";
import { ScholarshipPageActions } from "@/components/article/ScholarshipPageActions";
import { countryName, type Opportunity } from "@/data";
import { editorialProfile, preparationResources } from "@/lib/opportunity-editorial";
import { programmeCanonicalPath } from "@/lib/search";

function dateLabel(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Check the official call";
  return new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
}

function hasProgrammeSpecificApplicationSteps(steps: string[] | undefined): steps is string[] {
  if (!steps?.length) return false;
  const boilerplate = steps.map((step) => step.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim());
  const generic = boilerplate.every((step) =>
    /^(review|check|confirm) (the )?(current )?(eligibility|requirements|funding|deadline).*(official|provider|programme|program) page/.test(step) ||
    /^(submit|apply) through (the )?(official )?(application )?(route|portal|channel).*(deadline|provider)/.test(step) ||
    /^prepare the documents requested by the provider$/.test(step),
  );
  return !generic;
}

function fundingLabel(opportunity: Opportunity): string {
  const status = opportunity.verification?.funding?.status;
  if (status !== "confirmed" || !opportunity.amountText?.trim()) return "Not stated by provider";
  if (/not stated|not specified|unconfirmed|unknown|reported/i.test(opportunity.amountText)) return "Value not confirmed";
  if (opportunity.funding === "full") return "Full funding stated";
  if (opportunity.funding === "partial") return "Partial funding stated";
  if (opportunity.funding === "stipend") return "Stipend stated";
  if (opportunity.funding === "travel") return "Travel support stated";
  return "See provider terms";
}

/**
 * Type-aware programme journalism for live catalogue entries. Every factual claim is
 * anchored to the opportunity record and its provenance; unknown terms remain explicitly unknown.
 */
export function RuntimeOpportunityArticle({ opportunity, related = [] }: { opportunity: Opportunity; related?: Opportunity[] }) {
  const article = opportunity.article;
  const label = opportunity.shortTitle || opportunity.title;
  const profile = editorialProfile(opportunity);
  const deadline = dateLabel(opportunity.deadline);
  const resources = preparationResources(opportunity);
  const confirmedRequirements = opportunity.requirements.filter((item) => item.status === "confirmed");
  const requirementsToCheck = opportunity.requirements.filter((item) => item.status === "verify");
  const specificApplicationSteps = hasProgrammeSpecificApplicationSteps(article?.howToApply) ? article.howToApply : null;
  const isScholarship = ["scholarship", "bursary", "award"].includes(profile.singular);
  const isArchived = opportunity.archived === true;
  const benefits = article?.whatYouGet || (opportunity.verification?.funding?.status === "confirmed" ? opportunity.amountText : "The provider has not published a confirmed funding or benefits statement in the information available to Providia.");

  return (
    <article className="mx-auto max-w-[1080px] px-5 pb-14 pt-7 lg:px-10 lg:pt-12">
      <nav aria-label="Breadcrumb" className="mb-5 text-[14px] text-ink-3">
        <Link href="/opportunities" className="hover:text-ink">Opportunities</Link>
        {" / "}<Link href={`/${profile.taxonomy}`} className="hover:text-ink">{profile.plural[0].toUpperCase() + profile.plural.slice(1)}</Link>
        {" / "}<span aria-current="page">{label}</span>
      </nav>

      <header className="flex flex-col gap-4 border-b border-line pb-8">
        {isArchived ? <div role="status" className="rounded-lg border border-line bg-surface-2 px-4 py-3 text-[14px] leading-6 text-ink-2">This application cycle has closed. This page is retained as a historical reference; check the provider for any future cycle.</div> : null}
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-accent-soft px-3 py-1 text-[12px] font-semibold text-accent-soft-ink">
            Official-source check: {dateLabel(opportunity.lastVerified)}
          </span>
          {opportunity.deadline ? <DeadlineChip deadline={opportunity.deadline} /> : null}
        </div>
        <h1 className="max-w-[920px] text-[34px] font-[760] leading-[1.08] tracking-[-0.035em] lg:text-[50px]">{opportunity.title}</h1>
        <p className="max-w-[820px] text-[17px] leading-7 text-ink-2">{article?.dek || opportunity.summary}</p>
        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-line bg-surface p-4">
            <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Application deadline</dt>
            <dd className="mt-1 text-[16px] font-semibold text-ink">{deadline}</dd>
            {opportunity.deadlineNote ? <dd className="mt-1 text-[12px] text-ink-3">{opportunity.deadlineNote}</dd> : null}
          </div>
          <div className="rounded-lg border border-line bg-surface p-4">
            <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Location / destination</dt>
            <dd className="mt-1 text-[16px] font-semibold text-ink">{countryName(opportunity.country)}</dd>
          </div>
          <div className="rounded-lg border border-line bg-surface p-4">
            <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Funding and benefits</dt>
            <dd className="mt-1 text-[16px] font-semibold text-ink">{fundingLabel(opportunity)}</dd>
            {opportunity.verification?.funding?.status !== "confirmed" ? <dd className="mt-1 text-[12px] text-ink-3">Do not assume a stipend, fee waiver or cash award.</dd> : null}
          </div>
        </dl>

        <div className="rounded-xl border border-line bg-surface-2 p-5">
          <h2 className="mb-1 text-[18px] font-bold">{isArchived ? "Archived programme details" : profile.action}</h2>
          <p className="mb-4 text-[14px] leading-6 text-ink-2">
            Check the eligibility rules, selection process and deadline with the provider before submitting. Providia explains the published call; the provider makes all selection and award decisions.
          </p>
          <ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} placement="hero" kind={profile.singular} closed={isArchived} />
        </div>
      </header>

      <div className="mt-9 grid gap-9 lg:grid-cols-[minmax(0,1fr)_285px]">
        <div className="flex min-w-0 flex-col gap-9">
          <section aria-labelledby="eligibility">
            <h2 id="eligibility" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">Who is eligible for {label}?</h2>
            {article?.whoFor?.length ? (
              <ul className="list-disc space-y-2 pl-6 text-[16px] leading-7 text-ink-2">{article.whoFor.map((item, index) => <li key={index}>{item}</li>)}</ul>
            ) : <p className="text-[16px] leading-7 text-ink-2">{opportunity.eligibility.note || "The complete nationality, academic and experience criteria must be checked on the provider’s official page."}</p>}
            <p className="mt-3 text-[13px] leading-5 text-ink-3">The host country is not necessarily the nationality requirement. Check the provider’s exact eligible-country list and any residency conditions.</p>
          </section>

          <section aria-labelledby="benefits">
            <h2 id="benefits" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">{profile.fundingQuestion}</h2>
            <p className="text-[16px] leading-7 text-ink-2">{benefits}</p>
            {opportunity.verification?.funding?.status !== "confirmed" ? <p className="mt-3 text-[13px] leading-5 text-ink-3">Providia has not confirmed the monetary value or full benefits. Treat any unlisted support as unknown until the provider confirms it.</p> : null}
          </section>

          <section aria-labelledby="application-steps">
            <h2 id="application-steps" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">{isArchived ? "How the previous cycle worked" : `How to apply for ${label}`}</h2>
            {specificApplicationSteps ? (
              <ol className="list-decimal space-y-3 pl-6 text-[16px] leading-7 text-ink-2">{specificApplicationSteps.map((item, index) => <li key={index}>{item}</li>)}</ol>
            ) : (
              <div className="space-y-3 text-[16px] leading-7 text-ink-2">
                <p>Providia has not captured a programme-specific step-by-step application sequence for this listing. Start with the official call linked on this page and confirm that applications are open for the current cycle.</p>
                <p>Use the provider’s own instructions to prepare the required evidence, complete its application form and submit through its official channel.</p>
                <p>Keep a copy of your submission and any confirmation email. These are preparation steps, not a substitute for the provider’s published process.</p>
              </div>
            )}
            <div className="mt-5"><ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} placement="checklist" kind={profile.singular} closed={isArchived} /></div>
          </section>

          <section aria-labelledby="requirements">
            <h2 id="requirements" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">Documents and requirements</h2>
            {confirmedRequirements.length || requirementsToCheck.length ? (
              <ul className="space-y-3">
                {confirmedRequirements.map((req, index) => <li key={"confirmed-" + index} className="flex gap-3 text-[15px] leading-6 text-ink-2"><span aria-hidden="true" className="text-accent-soft-ink">✓</span><span>{req.label}</span></li>)}
                {requirementsToCheck.map((req, index) => <li key={"verify-" + index} className="text-[15px] leading-6 text-ink-2"><span className="font-semibold">Confirm with provider:</span> {req.label}</li>)}
              </ul>
            ) : <p className="text-[16px] leading-7 text-ink-2">A complete document list has not been confirmed. Check the official call for transcripts, references, identification, language evidence, portfolios or proposals before preparing your submission.</p>}
          </section>

          {article?.insight?.commonMistake || article?.tips ? (
            <section aria-labelledby="editorial-notes">
              <h2 id="editorial-notes" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">What applicants should pay attention to</h2>
              {article?.insight?.commonMistake ? <p className="mb-3 text-[16px] leading-7 text-ink-2"><strong>Potential pitfall:</strong> {article.insight.commonMistake}</p> : null}
              {article?.tips ? <p className="text-[16px] leading-7 text-ink-2">{article.tips}</p> : null}
              {article?.insight?.typicalTimeline ? <p className="mt-3 text-[15px] leading-6 text-ink-3"><strong>Selection timeline:</strong> {article.insight.typicalTimeline}</p> : null}
            </section>
          ) : null}

          {article?.pullQuote ? (
            <blockquote className="border-l-2 border-accent-soft-ink pl-5 text-[20px] font-semibold leading-8 text-ink-2">
              “{article.pullQuote}”
            </blockquote>
          ) : null}

          {article?.timeline?.length ? (
            <section aria-labelledby="programme-timeline">
              <h2 id="programme-timeline" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">Key dates and selection timeline</h2>
              <dl className="grid gap-3 sm:grid-cols-2">
                {article.timeline.map((item, index) => (
                  <div key={item.label + index} className="rounded-lg border border-line bg-surface p-4">
                    <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">{item.label}</dt>
                    <dd className="mt-1 text-[15px] leading-6 text-ink">{item.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          {article?.extraSections?.map((section, index) => (
            <section key={section.heading + index} aria-labelledby={`editorial-extra-${index}`}>
              <h2 id={`editorial-extra-${index}`} className="mb-3 text-[23px] font-bold tracking-[-0.02em]">{section.heading}</h2>
              <div className="space-y-3 text-[16px] leading-7 text-ink-2">
                {section.body.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}
              </div>
            </section>
          ))}

          <section aria-labelledby="questions">
            <h2 id="questions" className="mb-4 text-[23px] font-bold tracking-[-0.02em]">Questions about {label}</h2>
            <div className="space-y-5">
              <div><h3 className="font-semibold text-ink">When is the deadline?</h3><p className="mt-1 text-[15px] leading-6 text-ink-2">The deadline recorded by Providia is {deadline}{opportunity.deadlineNote ? ` (${opportunity.deadlineNote})` : ""}. Confirm the time zone and any amendments on the provider’s official page.</p></div>
              <div><h3 className="font-semibold text-ink">Who can apply?</h3><p className="mt-1 text-[15px] leading-6 text-ink-2">{opportunity.eligibility.note || "Eligibility depends on the provider’s nationality, academic level, location and experience requirements. Review the official criteria before applying."}</p></div>
              <div><h3 className="font-semibold text-ink">Is funding or compensation guaranteed?</h3><p className="mt-1 text-[15px] leading-6 text-ink-2">{opportunity.verification?.funding?.status === "confirmed" ? "The published benefits are described above. Selection remains competitive and the provider’s award terms control." : "Providia has not confirmed a monetary award or compensation amount. Do not assume funding is included unless the provider’s current terms say so."}</p></div>
              <div><h3 className="font-semibold text-ink">Where do I apply?</h3><p className="mt-1 text-[15px] leading-6 text-ink-2">{isArchived ? "This cycle is closed. Use the provider link to check for a future announcement; the archived application is no longer open." : `Apply through the official ${opportunity.provider} channel linked above. Providia does not receive your application or charge you to access the provider’s link.`}</p></div>
              {isScholarship ? <div><h3 className="font-semibold text-ink">Does admission guarantee a scholarship?</h3><p className="mt-1 text-[15px] leading-6 text-ink-2">Not necessarily. A course admission decision and a scholarship award may be separate processes. Check whether a separate scholarship application is required.</p></div> : null}
            </div>
          </section>

          <section aria-labelledby="preparation">
            <h2 id="preparation" className="mb-4 text-[23px] font-bold tracking-[-0.02em]">Prepare before you apply</h2>
            <p className="mb-4 text-[15px] leading-6 text-ink-2">Build the skills and application materials that can help you compete. These free Providia learning resources are relevant to this type of opportunity.</p>
            <ul className="grid gap-3 sm:grid-cols-2">
              {resources.map((resource) => <li key={resource.href} className="rounded-lg border border-line bg-surface p-4"><Link href={resource.href} className="font-semibold text-ink hover:text-accent-soft-ink">{resource.title}</Link><p className="mt-2 text-[13px] leading-5 text-ink-3">{resource.description}</p></li>)}
            </ul>
            <Link href="/learn" className="mt-4 inline-block text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">Explore all learning resources</Link>
          </section>
        </div>

        <aside className="h-fit space-y-5 lg:sticky lg:top-24">
          <div className="rounded-xl border border-line bg-surface p-5 shadow-1">
            <h2 className="text-[17px] font-bold">At a glance</h2>
            <dl className="mt-4 space-y-4 text-[14px]">
              <div><dt className="text-ink-3">Provider</dt><dd className="mt-1 font-semibold text-ink">{opportunity.provider}</dd></div>
              <div><dt className="text-ink-3">Deadline</dt><dd className="mt-1 font-semibold text-ink">{deadline}</dd></div>
              <div><dt className="text-ink-3">Opportunity type</dt><dd className="mt-1 font-semibold capitalize text-ink">{profile.singular}{isArchived ? " · archived" : ""}</dd></div>
              <div><dt className="text-ink-3">Levels</dt><dd className="mt-1 font-semibold text-ink">{opportunity.levels.join(", ") || "See provider criteria"}</dd></div>
              <div><dt className="text-ink-3">Fields</dt><dd className="mt-1 font-semibold text-ink">{opportunity.fields.join(", ")}</dd></div>
              <div><dt className="text-ink-3">Last checked</dt><dd className="mt-1 font-semibold text-ink">{dateLabel(opportunity.lastVerified)}</dd></div>
            </dl>
            <p className="mt-5 text-[12px] leading-5 text-ink-3">Providia summarises published sources. The provider’s current rules always take precedence.</p>
          </div>
          {!isArchived ? (
            <div className="rounded-xl border border-line bg-surface-2 p-5">
              <h2 className="text-[16px] font-semibold">Tracking several applications?</h2>
              <p className="mt-2 text-[14px] leading-6 text-ink-2">Compare deadlines and organise your next steps in one workspace.</p>
              <div className="mt-3"><ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} placement="bottom" kind={profile.singular} /></div>
            </div>
          ) : null}
        </aside>
      </div>

      <section className="mt-12 border-t border-line pt-6" aria-label="Editorial standards">
        <p className="text-[13px] leading-6 text-ink-3">
          Providia is an independent information service, not the awarding organisation. We summarise published sources and distinguish confirmed details from information that still needs checking. Read our <Link href="/methodology" className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">verification methodology</Link> and <Link href="/editorial" className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">editorial standards</Link>.
        </p>
      </section>

      {related.length ? (
        <section aria-labelledby="related-opportunities" className="mt-12 border-t border-line pt-8">
          <h2 id="related-opportunities" className="mb-4 text-[23px] font-bold tracking-[-0.02em]">{profile.related}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => <li key={item.id} className="rounded-lg border border-line bg-surface p-4"><Link href={programmeCanonicalPath(item)} className="text-[16px] font-semibold text-ink hover:text-accent-soft-ink">{item.shortTitle || item.title}</Link><p className="mt-2 text-[13px] leading-5 text-ink-3">{countryName(item.country)} · Deadline {dateLabel(item.deadline)}</p></li>)}
          </ul>
          <Link href="/opportunities" className="mt-5 inline-block text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">Explore all current opportunities</Link>
        </section>
      ) : null}
    </article>
  );
}
