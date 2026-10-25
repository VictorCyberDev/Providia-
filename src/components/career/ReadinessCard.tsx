import type { PrimaryView } from "@/lib/career/overview";
import { Card, Chip, Notice, ProgressBar, ReadinessChip } from "./ui";

/** Readiness label, what it means, coverage and what coverage means, why, and the plain statement that this is not a hiring probability. */
export function ReadinessCard({ p }: { p: PrimaryView }) {
  const r = p.readiness;
  const c = r.counts;
  return (
    <Card className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <ReadinessChip label={r.label} large />
        <p className="min-w-0 flex-1 text-[15px] leading-6 text-ink-2">{r.labelMeaning}</p>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[15px] font-semibold text-ink">Requirement coverage</p>
          <p className="text-[28px] font-bold tabular-nums tracking-[-0.03em] text-ink">{r.coverage}%</p>
        </div>
        <ProgressBar value={r.coverage} label={`Requirement coverage for ${p.role.name}: ${r.coverage} percent`} />
        <p className="text-[14px] leading-[22px] text-ink-3">{r.coverageMeaning}</p>
      </div>

      <ul className="flex flex-wrap gap-2" aria-label="Requirements by state">
        <li><Chip tone="accent">{c.met} of {c.total} met</Chip></li>
        {c.unknown > 0 && <li><Chip>{c.unknown} unknown</Chip></li>}
        {c.weak > 0 && <li><Chip tone="warning">{c.weak} claimed only</Chip></li>}
        {c.learning > 0 && <li><Chip>{c.learning} learning gap{c.learning === 1 ? "" : "s"}</Chip></li>}
        {c.proof > 0 && <li><Chip>{c.proof} proof gap{c.proof === 1 ? "" : "s"}</Chip></li>}
      </ul>

      <div>
        <h3 className="text-[16px] font-semibold text-ink">Why this label</h3>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-6 text-ink-2">
          {r.explanation.map((line) => <li key={line}>{line}</li>)}
        </ul>
        {c.unknown > 0 && <p className="mt-3 text-[14px] leading-[22px] text-ink-3">{r.unknownMeaning}</p>}
      </div>

      <Notice title="Readiness is not a hiring probability">
        <p>{r.disclaimer}</p>
      </Notice>
    </Card>
  );
}
