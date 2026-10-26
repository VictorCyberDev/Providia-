import type { HistoryEntry } from "@/lib/sources/public-provenance";
import { formatDay } from "@/lib/sources/public-provenance";

/**
 * Public change history. Built only from recorded change events (src/lib/sources/public-provenance.ts buildHistory): a deadline
 * that changed, a reopening, a closing, funding or eligibility that changed, a source that was restored. Each entry has a date
 * and what changed. An empty list says so plainly, and does not claim that nothing changed.
 */
export function ChangeHistory({ history }: { history: HistoryEntry[] }) {
  return (
    <section id="change-history" aria-labelledby="change-history-h" className="flex flex-col gap-3">
      <h2 id="change-history-h" className="text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink">
        Change history
      </h2>
      {history.length === 0 ? (
        <p className="max-w-3xl text-[16px] leading-[25px] text-ink-2" data-empty>
          No recorded changes. That means we have not recorded a change, not that nothing has changed. Check the official page for the latest.
        </p>
      ) : (
        <ol className="m-0 flex max-w-3xl flex-col gap-2 p-0">
          {history.map((h) => (
            <li key={h.id} className="list-none rounded-lg bg-surface px-4 py-3 shadow-1">
              <p className="text-[14px] font-semibold text-ink-3">
                <time dateTime={h.date}>{formatDay(h.date)}</time>
              </p>
              <p className="text-[16px] font-semibold leading-[23px] text-ink">{h.title}</p>
              {h.detail ? <p className="text-[15px] leading-[22px] text-ink-2">{h.detail}</p> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
