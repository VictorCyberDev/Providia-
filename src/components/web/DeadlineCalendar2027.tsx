import Link from "next/link";
import { GuideConversion } from "./GuideConversion";

import { upcomingApplicationMilestones } from "@/lib/search/application-milestones";

export function DeadlineCalendar2027() {
  const upcoming = upcomingApplicationMilestones();
  return (
    <section aria-labelledby="deadline-calendar" className="mb-9 space-y-5">
      <header>
        <p className="text-[12px] font-semibold uppercase tracking-wide text-accent-soft-ink">Decision calendar · selected official deadlines</p>
        <h2 id="deadline-calendar" className="mt-2 text-[26px] font-[740] tracking-tight text-ink sm:text-[30px]">2027-entry application milestones from official sources</h2>
        <p className="mt-2 max-w-[800px] text-[16px] leading-[25px] text-ink-2">
          These are selected deadlines checked against universities or scholarship providers, not every award on Providia. A fee-waiver deadline is not a scholarship deadline. All times use the time zone stated by the provider. Follow the official link before submitting.
        </p>
      </header>
      {upcoming.length ? (
        <div>
          <p id="deadline-table-instructions" className="mb-2 text-sm text-ink-2 sm:sr-only">Scroll sideways to see all columns. With a keyboard, focus the table region and use the arrow keys.</p>
          <div role="region" aria-label="Deadline calendar table" aria-describedby="deadline-table-instructions" tabIndex={0} className="overflow-x-auto rounded-xl border border-line bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <table className="w-full min-w-[650px] border-collapse text-left text-[14px] leading-[22px]">
              <thead className="bg-surface-2">
                <tr>{["Deadline / time","Application milestone","What to do"].map((label) =>
                  <th key={label} scope="col" className="border-b border-line px-4 py-3 font-semibold text-ink">{label}</th>
                )}</tr>
              </thead>
              <tbody>
                {upcoming.map((d) => (
                  <tr key={d.name} className="border-b border-line last:border-0">
                    <td className="whitespace-nowrap px-4 py-4 align-top font-semibold text-ink">{d.display}<span className="mt-1 block text-[12px] font-medium text-ink-3">{d.time}</span>{d.checked && <span className="mt-1 block text-[12px] font-medium text-ink-3">Checked {d.checked}</span>}</td>
                    <th scope="row" className="px-4 py-4 align-top font-normal text-ink"><span className="font-semibold">{d.name}</span><p className="mt-1 text-ink-2">{d.detail}</p></th>
                    <td className="px-4 py-4 align-top">
                      {d.guide && <Link href={d.guide} className="font-semibold text-accent-soft-ink underline-offset-4 hover:underline">Read the guide</Link>}
                      <a href={d.source} aria-label={`Official source: ${d.name}`} target="_blank" rel="noopener noreferrer" className="mt-2 block font-medium text-accent-soft-ink underline-offset-4 hover:underline">Official source</a>
                      {d.providerResource && <a href={d.providerResource.url} aria-label={`${d.providerResource.label}: ${d.name}`} target="_blank" rel="noopener noreferrer" className="mt-2 block font-medium text-accent-soft-ink underline-offset-4 hover:underline">{d.providerResource.label}</a>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="rounded-lg bg-surface p-5 text-[15px] text-ink-2">The selected application milestones have passed. Use the continuously updated opportunities below for current deadlines.</p>
      )}
      <div className="rounded-xl bg-surface-2 p-5 text-[15px] leading-[24px] text-ink-2">
        <h3 className="text-[18px] font-semibold text-ink">Before you commit to an application</h3>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5">
          <li>Confirm the programme is eligible for your nationality, degree level, field and academic results.</li>
          <li>Check the deadline’s exact time zone: 11:59 a.m. and 11:59 p.m. are not the same.</li>
          <li>Distinguish scholarship, university admission, nomination, document and fee-waiver deadlines.</li>
          <li>Save a copy of the provider’s current instructions; submit early and preserve confirmation.</li>
        </ol>
        <p className="mt-3 text-[13px]">The original calendar entries were checked 19 November 2026. Changes are not guaranteed to appear immediately: always follow the provider’s official page.</p>
      </div>
      <GuideConversion slug="closing-soon" placement="intro" label="Create my free deadline shortlist" />
    </section>
  );
}
