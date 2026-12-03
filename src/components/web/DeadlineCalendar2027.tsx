import Link from "next/link";
import { GuideConversion } from "./GuideConversion";

/** Human-reviewed 2026 deadlines for 2027 intake, separate from the live opportunity inventory. */
const deadlines = [
  {
    date: "2026-11-20", display: "20 Nov 2026", time: "Check official time",
    name: "Cambridge Mastercard Foundation — fee-waiver request only",
    detail: "For applicants whose country is not automatically exempt. This is NOT the master's scholarship deadline; apply by your specific course's funding date.",
    guide: "/guides/mastercard-foundation-scholarships-2027",
    source: "https://www.mastercardfoundation.fund.cam.ac.uk/apply/how-apply"
  },
  {
    date: "2026-11-30", display: "30 Nov 2026", time: "11:59 a.m. CET",
    name: "ETH Zurich Excellence Scholarship (ESOP)",
    detail: "Complete the master's admission and ESOP requirements within ETH's international application window.",
    guide: "/guides/eth-zurich-esop-scholarship-2027",
    source: "https://ethz.ch/en/studium/master/bewerbung/termine.html"
  },
  {
    date: "2026-11-30", display: "30 Nov 2026", time: "Check official time",
    name: "Berea College — international first-year admission",
    detail: "University admissions deadline, not a standalone scholarship application. Follow the international applicant checklist.",
    guide: "/guides/full-ride-usa-scholarships-2027",
    source: "https://www.berea.edu/admissions/admission-information/deadlines-and-important-dates"
  },
  {
    date: "2026-12-01", display: "1 Dec 2026", time: "23:59 CET",
    name: "Mundus MAPP — Erasmus Mundus scholarship-track deadline",
    detail: "Indicate scholarship interest in the programme admission form. Do not rely on the later self-funded deadline.",
    guide: "/guides/erasmus-mundus-scholarships-2027",
    source: "https://www.mundusmapp.org/admissions-calendar/"
  },
  {
    date: "2026-12-08", display: "8 Dec 2026", time: "16:00 GMT",
    name: "Commonwealth Shared Scholarships — 2027/28",
    detail: "Apply to an approved course and complete the CSC scholarship process, both on time.",
    guide: "/guides/commonwealth-shared-scholarship-2027",
    source: "https://cscuk.fcdo.gov.uk/shared/"
  }
] as const;

const fmtTime = (date: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);

export function DeadlineCalendar2027() {
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = deadlines.filter((d) => d.date >= today);
  return (
    <section aria-labelledby="deadline-calendar" className="mb-9 space-y-5">
      <header>
        <p className="text-[12px] font-semibold uppercase tracking-wide text-accent-soft-ink">Decision calendar · checked 19 November 2026</p>
        <h2 id="deadline-calendar" className="mt-2 text-[26px] font-[740] tracking-tight text-ink sm:text-[30px]">2027-entry application milestones from official sources</h2>
        <p className="mt-2 max-w-[800px] text-[16px] leading-[25px] text-ink-2">
          These are selected deadlines checked against universities or scholarship providers, not every award on Providia. A fee-waiver deadline is not a scholarship deadline. All times use the time zone stated by the provider. Follow the official link before submitting.
        </p>
      </header>
      {upcoming.length ? (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[650px] border-collapse text-left text-[14px] leading-[22px]">
            <thead className="bg-surface-2">
              <tr>{["Deadline / time","Application milestone","What to do"].map((label) =>
                <th key={label} scope="col" className="border-b border-line px-4 py-3 font-semibold text-ink">{label}</th>
              )}</tr>
            </thead>
            <tbody>
              {upcoming.map((d) => (
                <tr key={d.name} className="border-b border-line last:border-0">
                  <td className="whitespace-nowrap px-4 py-4 align-top font-semibold text-ink">{d.display}<span className="mt-1 block text-[12px] font-medium text-ink-3">{d.time}</span></td>
                  <td className="px-4 py-4 align-top text-ink"><span className="font-semibold">{d.name}</span><p className="mt-1 text-ink-2">{d.detail}</p></td>
                  <td className="px-4 py-4 align-top">
                    <Link href={d.guide} className="font-semibold text-accent-soft-ink underline-offset-4 hover:underline">Read the guide</Link>
                    <a href={d.source} target="_blank" rel="noopener noreferrer" className="mt-2 block font-medium text-accent-soft-ink underline-offset-4 hover:underline">Official source</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-lg bg-surface p-5 text-[15px] text-ink-2">The selected milestones from November–December 2026 have passed. Use the continuously updated opportunities below for current deadlines.</p>
      )}
      <div className="rounded-xl bg-surface-2 p-5 text-[15px] leading-[24px] text-ink-2">
        <h3 className="text-[18px] font-semibold text-ink">Before you commit to an application</h3>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5">
          <li>Confirm the programme is eligible for your nationality, degree level, field and academic results.</li>
          <li>Check the deadline’s exact time zone: 11:59 a.m. and 11:59 p.m. are not the same.</li>
          <li>Distinguish scholarship, university admission, nomination, document and fee-waiver deadlines.</li>
          <li>Save a copy of the provider’s current instructions; submit early and preserve confirmation.</li>
        </ol>
        <p className="mt-3 text-[13px]">Calendar reviewed {fmtTime(new Date("2026-11-19T00:00:00Z"))}. Future changes are not guaranteed to appear immediately: always follow the provider’s official page.</p>
      </div>
      <GuideConversion slug="closing-soon" placement="intro" label="Create my free deadline shortlist" />
    </section>
  );
}
