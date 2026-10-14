"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { fitLabel, PRIORITY_LABEL, type OpportunityIntel } from "@/lib/intel";
import { useRunAction } from "./useIntel";
import { ELIGIBILITY_LABEL } from "./WhyPanel";

/** Your Opportunity Radar: eligibility + private priority + qualitative fit + preparation. */
export function RadarCard({ top }: { top: OpportunityIntel }) {
  const run = useRunAction();
  const { o, match, priority, readiness, gaps, next, daysLeft } = top;
  const missing = gaps.filter((g) => g.severity !== "info" && g.category !== "profile" && g.category !== "deadline").length;
  const cell = "flex flex-col gap-0.5 rounded-[14px] bg-surface-2 px-3.5 py-3";
  const k = "text-[12px] font-bold tracking-[0.03em] text-ink-3";
  const v = "text-[16px] font-[650] text-ink";

  return (
    <section aria-labelledby="h-radar" className="rounded-xl bg-surface p-5 shadow-1 sm:p-6" data-testid="radar">
      <p className="text-[13px] font-bold tracking-[0.04em] text-accent-soft-ink">YOUR OPPORTUNITY RADAR</p>
      <h2 id="h-radar" className="mt-1.5 text-[20px] font-[700] leading-[26px] tracking-[-0.02em] text-ink">
        <Link href={`/app/s/${o.slug}#why`} className="hover:underline hover:decoration-line-strong hover:underline-offset-4">
          {o.shortTitle}
        </Link>
      </h2>
      <p className="mt-0.5 text-[14px] text-ink-3">{ELIGIBILITY_LABEL[match.eligibility.state]}</p>
      {priority?.reasons[0] && <p className="mt-1 text-[13px] leading-[18px] text-ink-3">{priority.reasons[0]}</p>}

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className={cell}>
          <dt className={k}>PRIORITY</dt>
          <dd className={cn(v, priority?.band === "focus-first" && "text-accent-soft-ink")} data-testid="radar-priority">
            {priority ? PRIORITY_LABEL[priority.band] : "Not prioritized"}
          </dd>
        </div>
        <div className={cell}>
          <dt className={k}>FIT</dt>
          <span aria-hidden className="hidden" data-testid="radar-match">
            {match.score === null ? "Can’t tell" : `${match.score}%`}
          </span>
          <dd className={cn(v, match.fit.band !== "unknown" && "text-accent-soft-ink")} data-testid="radar-fit">
            {fitLabel(match)}
          </dd>
        </div>
        <div className={cell}>
          <dt className={k}>MISSING</dt>
          <dd className={v} data-testid="radar-missing">
            {missing ? `${missing} to prepare` : "Nothing"}
          </dd>
        </div>
        <div className={cell}>
          <dt className={k}>READINESS</dt>
          <dd className={`${v} tabular`}>{readiness.pct === null ? "–" : `${readiness.pct}%`}</dd>
        </div>
      </dl>

      {next && (
        <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] text-ink-3">
              Next best action · <span className={cn("tabular", daysLeft <= 14 && "font-[600] text-warning")}>{daysLeft === 0 ? "closes today" : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`}</span>
            </p>
            <p className="mt-0.5 text-[16px] font-[600] leading-[22px] text-ink" data-testid="radar-next">
              {next.action.label}
            </p>
            <p className="mt-0.5 text-[14px] leading-5 text-ink-3">{next.reason}</p>
          </div>
          <Button size="md" variant="secondary" onClick={() => run(next.action, o)} iconRight={<ArrowRight aria-hidden className="size-4" />} className="shrink-0 max-sm:w-full">
            {next.action.external ? "Official page" : "Go"}
          </Button>
        </div>
      )}
      <p className="mt-3 text-[13px] text-ink-3">
        Priority helps you decide what to inspect first. Fit is preference alignment, not a prediction.{" "}
        <Link href={`/app/s/${o.slug}#why`} className="font-semibold text-accent-soft-ink hover:underline">
          See why
        </Link>
      </p>
    </section>
  );
}
