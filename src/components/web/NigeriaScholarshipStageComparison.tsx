import Link from "next/link";

export function NigeriaScholarshipStageComparison() {
  const link = "font-medium text-accent-soft-ink underline underline-offset-[3px]";
  return (
    <section id="compare-local-undergraduate-awards" aria-labelledby="ng-undergrad-stage-heading" className="mt-10 scroll-mt-24 rounded-lg bg-surface p-5 shadow-1 sm:p-6">
      <h2 id="ng-undergrad-stage-heading" className="text-xl font-semibold text-ink">Already admitted or already studying?</h2>
      <p className="mt-2 max-w-prose text-sm leading-6 text-ink-2">
        For undergraduate scholarships in Nigeria, start with the application stage the sponsor asks for. A JAMB score is not the same as an admission offer, and an offer is not the same as current enrolment.
      </p>
      <dl className="mt-4 grid gap-3 md:grid-cols-3">
        <div className="min-w-0 rounded-md border border-line p-4">
          <dt className="font-semibold text-ink">Waiting for an offer</dt>
          <dd className="mt-1 text-sm leading-6 text-ink-2">
            Check whether the award accepts applicants who have not yet been admitted. Prepare your exam results, but do not describe yourself as admitted or enrolled until you can prove it.
          </dd>
        </div>
        <div className="min-w-0 rounded-md border border-line p-4">
          <dt className="font-semibold text-ink">Have an offer</dt>
          <dd className="mt-1 text-sm leading-6 text-ink-2">
            Check what counts as proof of admission and when the original is due. For example, the{" "}
            <a className={link} href="https://femalescholars.org/faq/">Female Scholars Foundation FAQ</a>{" "}
            explains when it accepts JAMB portal evidence and asks for the original admission letter.
          </dd>
        </div>
        <div className="min-w-0 rounded-md border border-line p-4">
          <dt className="font-semibold text-ink">Already enrolled</dt>
          <dd className="mt-1 text-sm leading-6 text-ink-2">
            Check the required year and course before requesting a transcript. For example, the{" "}
            <a className={link} href="https://waawfoundation.org/scholarship/">WAAW Foundation criteria</a>{" "}
            require current enrolment and distinguish between early years and third year on a five-year course.
          </dd>
        </div>
      </dl>
      <p className="mt-4 text-sm leading-6 text-ink-3">
        The provider links illustrate different requirements; they do not indicate that applications are open.{" "}
        <Link href="/guides/how-to-apply-for-scholarships-in-nigeria" className={link}>See what to prepare before applying</Link>.
      </p>
    </section>
  );
}
