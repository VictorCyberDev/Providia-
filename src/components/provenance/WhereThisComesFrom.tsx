import type { PublicFact, PublicProvenance } from "@/lib/sources/public-provenance";
import { formatDay } from "@/lib/sources/public-provenance";

/**
 * "Where this comes from": a public, server-rendered, no-JavaScript panel for a listing. For each important fact it shows the
 * value, the source (with a link to the official page), when that source was last checked, whether it changed, how far it is
 * confirmed and whether the source can be reached. Each fact is a native <details>, so it is keyboard operable and collapsible
 * without script, and its content is in the HTML for crawlers. Wording comes from src/lib/sources/public-provenance.ts, which
 * never produces the word "Verified" and says "Not confirmed" for anything unknown.
 */

const chip = "inline-flex min-h-6 items-center rounded-full px-2.5 py-0.5 text-[13px] font-semibold leading-[18px]";
const chipTone: Record<PublicFact["check"]["state"], string> = {
  confirmed: "bg-success-soft text-accent-soft-ink",
  changed: "bg-warning-soft text-warning",
  not_confirmed: "bg-surface-2 text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line-strong)]",
  under_review: "bg-warning-soft text-warning",
  sources_disagree: "bg-warning-soft text-warning",
  read_automatically: "bg-surface-2 text-ink-2",
  reviewed: "bg-accent-soft text-accent-soft-ink",
};

function FactRow({ fact }: { fact: PublicFact }) {
  return (
    <li className="list-none">
      <details className="group rounded-lg bg-surface shadow-1" data-fact={fact.key}>
        <summary className="flex min-h-14 cursor-pointer list-none flex-col gap-1 rounded-lg px-4 py-3 outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:flex-row sm:items-baseline sm:gap-4 [&::-webkit-details-marker]:hidden">
          <span className="w-40 shrink-0 text-[13px] font-semibold uppercase tracking-[0.05em] text-ink-3">{fact.label}</span>
          <span className={fact.known ? "min-w-0 flex-1 text-[16px] leading-[23px] text-ink" : "min-w-0 flex-1 text-[16px] leading-[23px] text-ink-2"}>{fact.value}</span>
          <span className={`${chip} ${chipTone[fact.check.state]} self-start`}>{fact.check.label}</span>
          <span aria-hidden="true" className="hidden text-ink-3 sm:inline">
            <span className="group-open:hidden">Details</span>
            <span className="hidden group-open:inline">Hide</span>
          </span>
        </summary>
        <dl className="grid gap-x-6 gap-y-3 border-t border-line px-4 py-4 text-[15px] leading-[22px] sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="font-semibold text-ink-3">Source</dt>
          <dd className="min-w-0 text-ink-2">
            {fact.source ? (
              <>
                <a href={fact.source.url} rel="noopener noreferrer" className="break-all font-semibold text-accent-soft-ink underline underline-offset-[3px] hover:text-ink">
                  {fact.source.url}
                </a>
                <span className="block text-[14px] text-ink-3">{fact.source.kind}{fact.source.tier ? ` · tier ${fact.source.tier} of 4` : ""}</span>
              </>
            ) : (
              "No source recorded. Not confirmed."
            )}
          </dd>
          <dt className="font-semibold text-ink-3">Last checked</dt>
          <dd className="text-ink-2">
            {fact.checkedLabel}
            {fact.lastChecked ? <span className="text-ink-3"> ({formatDay(fact.lastChecked)})</span> : null}
          </dd>
          <dt className="font-semibold text-ink-3">Changed since</dt>
          <dd className="text-ink-2">{fact.changed.changed ? `Yes${fact.changed.on ? `. Last change recorded ${formatDay(fact.changed.on)}.` : "."}` : "No change recorded."}</dd>
          <dt className="font-semibold text-ink-3">How sure we are</dt>
          <dd className="text-ink-2">
            <span className="font-semibold text-ink">{fact.check.label}.</span> {fact.check.meaning}
          </dd>
          <dt className="font-semibold text-ink-3">Source health</dt>
          <dd className="text-ink-2">
            <span className="font-semibold text-ink">{fact.health.label}.</span> {fact.health.meaning}
          </dd>
        </dl>
      </details>
    </li>
  );
}

export function WhereThisComesFrom({ provenance, officialUrl }: { provenance: PublicProvenance; officialUrl?: string }) {
  const { summary } = provenance;
  return (
    <section id="where-this-comes-from" aria-labelledby="where-this-comes-from-h" className="flex flex-col gap-4">
      <div className="flex max-w-3xl flex-col gap-2">
        <h2 id="where-this-comes-from-h" className="text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink">
          Where this comes from
        </h2>
        <p className="text-[16px] leading-[25px] text-ink-2">
          Each detail below shows where Providia got it, when that source was last checked, whether it changed, and whether the source can be reached. Providia is not the organiser. Always confirm on the official page before you apply.
        </p>
        <p className="text-[15px] leading-[22px] text-ink-2" data-summary>
          <span className="font-semibold text-ink">{summary.checkedLabel}.</span> <span className="font-semibold text-ink">Source health: {summary.health.label}.</span>{" "}
          {officialUrl ? (
            <a href={officialUrl} rel="noopener noreferrer" className="font-semibold text-accent-soft-ink underline underline-offset-[3px] hover:text-ink">
              Open the official page
            </a>
          ) : null}
        </p>
      </div>
      <ul className="m-0 flex flex-col gap-2 p-0">
        {provenance.facts.map((f) => (
          <FactRow key={f.key} fact={f} />
        ))}
      </ul>
    </section>
  );
}
