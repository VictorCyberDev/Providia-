import Link from "next/link";
import type { PrimaryView } from "@/lib/career/overview";
import { Card, day } from "./ui";

/** What changed since the previous stored snapshot for this goal. Silent when nothing changed, and honest when there is nothing to compare. */
export function DeltaCard({ p, more = true }: { p: PrimaryView; more?: boolean }) {
  const d = p.changes;
  const last = p.history.at(-1);
  return (
    <Card className="flex flex-col gap-3">
      {d.first ? (
        <p className="text-[15px] leading-6 text-ink-2">This is your first snapshot for this goal. From now on, each time your evidence changes you will see here what moved: skills that went up, your label, and your next best action.</p>
      ) : d.summary.length === 0 ? (
        <p className="text-[15px] leading-6 text-ink-2">Nothing has changed since your previous snapshot.</p>
      ) : (
        <>
          <p className="text-[15px] font-semibold text-ink">Since your previous snapshot{d.changedAt ? `, ${day(d.changedAt)}` : ""}</p>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-6 text-ink-2">
            {d.summary.map((s) => <li key={s}>{s}</li>)}
          </ul>
        </>
      )}
      {last && <p className="text-[13px] text-ink-3">{p.history.length} snapshot{p.history.length === 1 ? "" : "s"} stored. Latest {day(last.at)}.</p>}
      {more && <p><Link href="/app/career/progress" className="text-[15px] font-semibold text-accent underline-offset-4 hover:underline">See progress over time</Link></p>}
    </Card>
  );
}
