import Link from "next/link";
import { DeadlineChip } from "@/components/opportunity/DeadlineChip";
import { ScholarshipPageActions } from "@/components/article/ScholarshipPageActions";
import { countryName, type Opportunity } from "@/data";
import { programmeCanonicalPath, kindOfOpportunity, taxonomyForKind } from "@/lib/search";
import { getCourse } from "@/lib/learn/catalog";

const KIND_LABEL: Record<string, { singular: string; plural: string; action: string; benefit: string }> = {
  scholarship: { singular: "scholarship", plural: "scholarships", action: "apply", benefit: "Funding and award" },
  bursary: { singular: "bursary", plural: "bursaries", action: "apply", benefit: "Financial support" },
  award: { singular: "award", plural: "awards", action: "apply", benefit: "Award and benefits" },
  fellowship: { singular: "fellowship", plural: "fellowships", action: "apply", benefit: "Fellowship support" },
  grant: { singular: "grant", plural: "grants", action: "apply", benefit: "Grant funding" },
  competition: { singular: "competition", plural: "competitions", action: "enter", benefit: "Prizes and recognition" },
  internship: { singular: "internship", plural: "internships", action: "apply", benefit: "Placement and benefits" },
  graduate_programme: { singular: "graduate programme", plural: "graduate programmes", action: "apply", benefit: "Programme benefits" },
  traineeship: { singular: "traineeship", plural: "traineeships", action: "apply", benefit: "Training and placement" },
  apprenticeship: { singular: "apprenticeship", plural: "apprenticeships", action: "apply", benefit: "Training and placement" },
  job: { singular: "role", plural: "roles", action: "apply", benefit: "Role details" },
  accelerator: { singular: "accelerator", plural: "accelerators", action: "apply", benefit: "Founder support" },
  research_opportunity: { singular: "research opportunity", plural: "research opportunities", action: "apply", benefit: "Research support" },
  research: { singular: "research opportunity", plural: "research opportunities", action: "apply", benefit: "Research support" },
  exchange: { singular: "exchange programme", plural: "exchange programmes", action: "apply", benefit: "Programme support" },
  training: { singular: "training programme", plural: "training programmes", action: "apply", benefit: "Training and certification" },
  conference: { singular: "conference", plural: "conferences", action: "apply", benefit: "Participation details" },
  other: { singular: "opportunity", plural: "opportunities", action: "apply", benefit: "Programme details" },
};

const COURSES_BY_KIND: Record<string, string[]> = {
  scholarship: ["how-to-find-scholarships", "scholarship-application-mastery", "personal-statements", "cv-and-resume-mastery"],
  bursary: ["how-to-find-scholarships", "scholarship-application-mastery", "personal-statements"],
  award: ["scholarship-application-mastery", "personal-statements", "cv-and-resume-mastery"],
  fellowship: ["fellowship-applications", "personal-statements", "research-proposals", "recommendation-letters"],
  grant: ["grant-applications", "research-proposals", "financial-literacy-for-founders"],
  competition: ["startup-ideation", "startup-validation", "build-a-technical-portfolio", "entrepreneurship-fundamentals"],
  internship: ["cv-and-resume-mastery", "behavioral-interviews", "technical-interview-preparation"],
  graduate_programme: ["cv-and-resume-mastery", "behavioral-interviews", "international-study-applications"],
  traineeship: ["cv-and-resume-mastery", "behavioral-interviews", "remote-work-readiness"],
  apprenticeship: ["cv-and-resume-mastery", "job-search-systems", "technical-interview-preparation"],
  job: ["cv-and-resume-mastery", "job-search-systems", "behavioral-interviews"],
  accelerator: ["entrepreneurship-fundamentals", "startup-validation", "go-to-market-strategy"],
  research_opportunity: ["research-proposals", "advanced-python", "python-fundamentals"],
  research: ["research-proposals", "advanced-python", "python-fundamentals"],
  exchange: ["international-study-applications", "personal-statements", "cv-and-resume-mastery"],
  training: ["career-strategy-in-the-ai-age", "cv-and-resume-mastery", "remote-work-readiness"],
  conference: ["executive-communication", "research-proposals", "linkedin-profile-strategy"],
  other: ["cv-and-resume-mastery", "personal-statements", "job-search-systems"],
};

function sourceHost(source: string) {
  try {
    return new URL(source).hostname;
  } catch {
    return "provider website";
  }
}

function dateLabel(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Check the official call";
  return new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
}

function courseRecommendations(kind: string) {
  return (COURSES_BY_KIND[kind] ?? COURSES_BY_KIND.other)
    .map((slug) => getCourse(slug))
    .filter((course) => course !== undefined)
    .slice(0, 3);
}

export function RuntimeOpportunityArticle({
  opportunity,
  related = [],
  archived = opportunity.archived === true,
}: {
  opportunity: Opportunity;
  related?: Opportunity[];
  archived?: boolean;
}) {
  const article = opportunity.article;
  const label = opportunity.shortTitle || opportunity.title;
  const kind = kindOfOpportunity(opportunity);
  const editorial = KIND_LABEL[kind] ?? KIND_LABEL.other;
  const deadline = dateLabel(opportunity.deadline);
  const fundingStatus = opportunity.verification?.funding?.status;
  const fundingConfirmed = (fundingStatus === "confirmed" && Boolean(opportunity.amountText.trim())) || (!opportunity.verification && Boolean(opportunity.amountText.trim()));
  const articleBenefits = article?.whatYouGet?.trim() ?? "";
  const unconfirmedFinancialClaim = /fully funded|partially funded|partial funding|full tuition|tuition waiver|stipend|grant of|award of|travel allowance|accommodation|fee waiver|\b(?:USD|NGN|EUR|GBP)\b|[$₦€£]/i.test(articleBenefits);
  const benefitsText = articleBenefits && (fundingConfirmed || !unconfirmedFinancialClaim)
    ? articleBenefits
    : fundingConfirmed ? opportunity.amountText : "The current source record does not confirm a funding amount or complete financial benefit package. Check the provider’s published terms.";
  const confirmedRequirements = opportunity.requirements.filter((item) => item.status === "confirmed");
  const requirementsToCheck = opportunity.requirements.filter((item) => item.status === "verify");
  const courses = courseRecommendations(kind);
  const applicationSteps = (article?.howToApply ?? []).filter((step) => !/review current eligibility, funding and deadline on the official programme page|submit through the official application route before the deadline|confirm the current award and academic requirements on the official scholarship page|prepare the documents requested by the provider|submit through the official provider.s application channel before the deadline/i.test(step));
  const sourceLinks = [...new Set([opportunity.officialUrl, ...(opportunity.sources ?? [])])].filter((url) => /^https:\/\//.test(url)).slice(0, 4);

  return (
    <article className="mx-auto max-w-[1080px] px-5 pb-14 pt-7 lg:px-10 lg:pt-12">
      <nav aria-label="Breadcrumb" className="mb-5 text-[14px] text-ink-3">
        <Link href={`/${taxonomyForKind(kind)}`} className="hover:text-ink">{editorial.plural}</Link>
        {" / "}<span aria-current="page">{label}</span>
      </nav>

      <header className="flex flex-col gap-4 border-b border-line pb-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-accent-soft px-3 py-1 text-[12px] font-semibold text-accent-soft-ink">
            Provider information checked {dateLabel(opportunity.lastVerified)}
          </span>
          {archived ? <span className="rounded-full border border-line bg-surface-2 px-3 py-1 text-[12px] font-semibold text-ink-2">Closed cycle · historical record</span> : opportunity.deadline ? <DeadlineChip deadline={opportunity.deadline} /> : null}
        </div>
        <h1 className="max-w-[920px] text-[34px] font-[760] leading-[1.08] tracking-[-0.035em] lg:text-[50px]">
          {opportunity.title}
        </h1>
        <p className="max-w-[820px] text-[17px] leading-7 text-ink-2">
          {article?.dek || opportunity.summary}
        </p>
        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-line bg-surface p-4">
            <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">{archived ? "Past deadline" : "Application deadline"}</dt>
            <dd className="mt-1 text-[16px] font-semibold text-ink">{deadline}</dd>
            {opportunity.deadlineNote ? <dd className="mt-1 text-[12px] text-ink-3">{opportunity.deadlineNote}</dd> : null}
          </div>
          <div className="rounded-lg border border-line bg-surface p-4">
            <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Location</dt>
            <dd className="mt-1 text-[16px] font-semibold text-ink">{countryName(opportunity.country)}</dd>
          </div>
          <div className="rounded-lg border border-line bg-surface p-4">
            <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">{editorial.benefit}</dt>
            <dd className="mt-1 text-[14px] leading-6 font-semibold text-ink">{fundingConfirmed ? opportunity.amountText : "Not confirmed in the current source record"}</dd>
          </div>
        </dl>

        <div className="rounded-xl border border-line bg-surface-2 p-5">
          <h2 className="mb-1 text-[18px] font-bold">{archived ? "This application cycle has closed" : `Considering this ${editorial.singular}?`}</h2>
          <p className="mb-4 text-[14px] leading-6 text-ink-2">
            {archived ? "This page is retained as a historical reference and is not an open call. Check the provider’s current website for any later cycle." : "Check the eligibility rules, prepare the evidence requested by the provider and work backwards from the deadline. The provider makes the final selection."}
          </p>
          {!archived ? <ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} placement="hero" kind={kindOfOpportunity(opportunity)} closed={archived} /> : null}
        </div>
      </header>

      <div className="mt-9 grid gap-9 lg:grid-cols-[minmax(0,1fr)_285px]">
        <div className="flex min-w-0 flex-col gap-9">
          <section aria-labelledby="eligibility">
            <h2 id="eligibility" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">Eligibility for {label}</h2>
            {article?.whoFor?.length ? (
              <ul className="list-disc space-y-2 pl-6 text-[16px] leading-7 text-ink-2">
                {article.whoFor.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            ) : (
              <p className="text-[16px] leading-7 text-ink-2">
                {opportunity.eligibility.note || "The available record does not contain a complete eligibility statement. Check nationality, age, study level, field and enrolment conditions in the provider's current call."}
              </p>
            )}
            <p className="mt-3 text-[13px] leading-5 text-ink-3">
              The host country is not necessarily the nationality or residence restriction. Use the provider&apos;s eligibility rules for the final decision.
            </p>
          </section>

          <section aria-labelledby="benefits">
            <h2 id="benefits" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">{archived ? `What did ${label} offer?` : `What does ${label} offer?`}</h2>
            <p className="text-[16px] leading-7 text-ink-2">
              {benefitsText}
            </p>
            {!fundingConfirmed ? (
              <p className="mt-3 text-[13px] leading-5 text-ink-3">
                Providia has not treated an unspecified amount as partial or full funding. Confirm fees, stipends, travel, accommodation and other conditions with the provider.
              </p>
            ) : null}
          </section>

          <section aria-labelledby="application-steps">
            <h2 id="application-steps" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">{archived ? `How the ${label} cycle worked` : `Application instructions for ${label}`}</h2>
            {applicationSteps.length ? (
              <ol className="list-decimal space-y-3 pl-6 text-[16px] leading-7 text-ink-2">
                {applicationSteps.map((item, index) => <li key={index}>{item.replace(/^\d+\.\s*/, "")}</li>)}
              </ol>
            ) : (
              <p className="text-[16px] leading-7 text-ink-2">
                Providia has not transcribed a sufficiently specific step-by-step application sequence for this call. Use the provider’s current application guide for the exact order, required documents and submission method.
              </p>
            )}
            <div className="mt-5">
              {!archived ? <ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} placement="checklist" kind={kindOfOpportunity(opportunity)} closed={archived} /> : null}
            </div>
          </section>

          {confirmedRequirements.length || requirementsToCheck.length ? (
            <section aria-labelledby="required-docs">
              <h2 id="required-docs" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">Documents and preparation checklist</h2>
              <ul className="space-y-3">
                {confirmedRequirements.map((req, index) => (
                  <li key={"confirmed-" + index} className="flex gap-3 text-[15px] leading-6 text-ink-2">
                    <span aria-hidden="true" className="text-accent-soft-ink">✓</span><span>{req.label}</span>
                  </li>
                ))}
                {requirementsToCheck.map((req, index) => (
                  <li key={"verify-" + index} className="text-[15px] leading-6 text-ink-2">
                    <span className="font-semibold">Confirm with provider:</span> {req.label}
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section aria-labelledby="documents">
              <h2 id="documents" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">{archived ? "What did applicants need to prepare?" : "What should applicants prepare?"}</h2>
              <p className="text-[16px] leading-7 text-ink-2">
                The available record does not establish a definitive document list. Check the official call for transcripts, identification, references, statements, portfolios, proposals or other materials before uploading anything.
              </p>
            </section>
          )}

          {article?.insight?.commonMistake || article?.tips ? (
            <section aria-labelledby="application-notes">
              <h2 id="application-notes" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">Preparation notes</h2>
              {article?.insight?.commonMistake ? <p className="mb-3 text-[16px] leading-7 text-ink-2"><strong>Point to check:</strong> {article.insight.commonMistake}</p> : null}
              {article?.tips ? <p className="text-[16px] leading-7 text-ink-2">{article.tips}</p> : null}
              {article?.insight?.typicalTimeline ? <p className="mt-3 text-[15px] leading-6 text-ink-3"><strong>Timing:</strong> {article.insight.typicalTimeline}</p> : null}
            </section>
          ) : null}

          {courses.length ? (
            <section aria-labelledby="study-material">
              <h2 id="study-material" className="mb-2 text-[23px] font-bold tracking-[-0.02em]">Prepare before you apply</h2>
              <p className="mb-4 text-[15px] leading-6 text-ink-2">
                These free Providia learning modules cover skills that may help with this application. They are preparation resources, not provider requirements or endorsements.
              </p>
              <ul className="grid gap-3 sm:grid-cols-2">
                {courses.map((course) => (
                  <li key={course.slug} className="rounded-lg border border-line bg-surface p-4">
                    <Link href={`/learn/${course.slug}`} className="font-semibold text-ink hover:text-accent-soft-ink">{course.title}</Link>
                    <p className="mt-2 text-[13px] leading-5 text-ink-3">{course.summary}</p>
                    <p className="mt-3 text-[12px] font-semibold text-accent-soft-ink">{course.estimatedHours} hours · {course.modules.length} modules</p>
                  </li>
                ))}
              </ul>
              <Link href="/learn" className="mt-4 inline-block text-[14px] font-semibold text-accent-soft-ink underline underline-offset-2">Explore all learning resources</Link>
            </section>
          ) : null}

          <section aria-labelledby="questions">
            <h2 id="questions" className="mb-4 text-[23px] font-bold tracking-[-0.02em]">Questions applicants should check</h2>
            <div className="space-y-5">
              <div>
                <h3 className="font-semibold text-ink">{archived ? "When did the cycle close?" : "When is the deadline?"}</h3>
                <p className="mt-1 text-[15px] leading-6 text-ink-2">{archived ? "The cycle closed on " : "The listed date is "}{deadline}{opportunity.deadlineNote ? ` (${opportunity.deadlineNote})` : ""}. Confirm the time zone and any amendments on the official page.</p>
              </div>
              <div>
                <h3 className="font-semibold text-ink">{archived ? "Was the opportunity open internationally?" : "Is the opportunity open internationally?"}</h3>
                <p className="mt-1 text-[15px] leading-6 text-ink-2">{opportunity.eligibility.countries === "any" ? "The current record indicates broad international eligibility; check the provider's exclusions and residency rules." : Array.isArray(opportunity.eligibility.countries) && opportunity.eligibility.countries.length ? `The recorded eligible countries include: ${opportunity.eligibility.countries.map(countryName).join(", ")}. Check the current provider list before applying.` : "The available official record does not publish a complete nationality list. Check the provider’s application rules before applying."}</p>
              </div>
              <div>
                <h3 className="font-semibold text-ink">{archived ? "Where can I check for a later cycle?" : "Where should I submit?"}</h3>
                <p className="mt-1 text-[15px] leading-6 text-ink-2">{archived ? "Check the provider’s official website for any later cycle; this historical application is closed." : "Use the provider’s official application route. Providia does not accept applications or decide who is selected."}</p>
              </div>
            </div>
          </section>

          <section aria-labelledby="sources">
            <h2 id="sources" className="mb-3 text-[23px] font-bold tracking-[-0.02em]">Official sources and verification</h2>
            <p className="mb-3 text-[14px] leading-6 text-ink-2">This page is a guide to the published call, not a substitute for it. If a provider updates its rules, the provider&apos;s current notice takes precedence.</p>
            <ul className="space-y-2">
              {sourceLinks.map((source, index) => (
                <li key={source}><a href={source} target="_blank" rel="noopener noreferrer" className="break-all text-[14px] font-semibold text-accent-soft-ink underline underline-offset-2">{index === 0 ? "Official provider · " + sourceHost(source) : "Further source · " + sourceHost(source)}</a></li>
              ))}
            </ul>
            <p className="mt-3 text-[12px] leading-5 text-ink-3">Last source check: {dateLabel(opportunity.lastVerified)}. <Link href="/methodology" className="underline underline-offset-2">How Providia verifies listings</Link> · <Link href="/editorial" className="underline underline-offset-2">Editorial standards and corrections</Link>.</p>
          </section>
        </div>

        <aside className="h-fit space-y-5 lg:sticky lg:top-24">
          <div className="rounded-xl border border-line bg-surface p-5 shadow-1">
            <h2 className="text-[17px] font-bold">At a glance</h2>
            <dl className="mt-4 space-y-4 text-[14px]">
              <div><dt className="text-ink-3">Provider</dt><dd className="mt-1 font-semibold text-ink">{opportunity.provider}</dd></div>
              <div><dt className="text-ink-3">Opportunity type</dt><dd className="mt-1 font-semibold text-ink">{editorial.singular}</dd></div>
              <div><dt className="text-ink-3">{archived ? "Past deadline" : "Deadline"}</dt><dd className="mt-1 font-semibold text-ink">{deadline}</dd></div>
              <div><dt className="text-ink-3">Levels</dt><dd className="mt-1 font-semibold text-ink">{opportunity.levels.length ? opportunity.levels.join(", ") : "Not specified by the provider"}</dd></div>
              <div><dt className="text-ink-3">Fields</dt><dd className="mt-1 font-semibold text-ink">{opportunity.fields.length && !opportunity.fields.includes("any") ? opportunity.fields.join(", ") : "Not specified by the provider"}</dd></div>
              <div><dt className="text-ink-3">Last checked</dt><dd className="mt-1 font-semibold text-ink">{dateLabel(opportunity.lastVerified)}</dd></div>
            </dl>
            <p className="mt-5 text-[12px] leading-5 text-ink-3">Providia summarises information in published sources. The provider&apos;s current terms always take precedence.</p>
          </div>
          <div className="rounded-xl border border-line bg-surface-2 p-5">
            <h2 className="text-[16px] font-semibold">Managing several applications?</h2>
            <p className="mt-2 text-[14px] leading-6 text-ink-2">Keep deadlines, documents and next steps organised in one workspace.</p>
            <div className="mt-3">{!archived ? <ScholarshipPageActions slug={opportunity.slug} officialUrl={opportunity.officialUrl} placement="bottom" kind={kindOfOpportunity(opportunity)} closed={archived} /> : null}</div>
          </div>
        </aside>
      </div>

      {related.length ? (
        <section aria-labelledby="related-opportunities" className="mt-12 border-t border-line pt-8">
          <h2 id="related-opportunities" className="mb-4 text-[23px] font-bold tracking-[-0.02em]">{archived ? "Current opportunities to consider" : "Related opportunities to compare"}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => (
              <li key={item.id} className="rounded-lg border border-line bg-surface p-4">
                <Link href={programmeCanonicalPath(item)} className="text-[16px] font-semibold text-ink hover:text-accent-soft-ink">{item.shortTitle || item.title}</Link>
                <p className="mt-2 text-[13px] leading-5 text-ink-3">{countryName(item.country)} · {dateLabel(item.deadline)}</p>
                <p className="mt-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3">{KIND_LABEL[kindOfOpportunity(item)]?.singular ?? "Opportunity"}</p>
              </li>
            ))}
          </ul>
          <Link href="/opportunities" className="mt-5 inline-block text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">Browse all current opportunities</Link>
        </section>
      ) : null}
    </article>
  );
}
