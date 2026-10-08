"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { matchLabel, type OpportunityIntel } from "@/lib/intel";
import { useRunAction } from "./useIntel";
import { ELIGIBILITY_LABEL } from "./WhyPanel";

/**
 * Your Opportunity Radar on Home: the top opportunity from src/lib/intel/radar.ts with its match, why, what's
 * missing, readiness, next best action and deadline. Each figure is counted from the same structured slice.
 */
export function RadarCard({ top }: { top: OpportunityIntel }) {
  const run = useRunAction();
  const { o, match, why, readiness, gaps, next, daysLeft } = top;
  const missing = gaps.filter((g) => g.severity !== "info" && g.category !== "deadline").length;
  const cell = "flex flex-col gap-0.5 rounded-[14px] bg-surface-2 px-3.5 py-3";
  const k = "text-[12px] font-bold tracking-[0.03em] text-ink-3";
  const v = "tabular text-[16px] font-[650] text-ink";

  return (
    <section aria-labelledby="h-radar" className="rounded-xl bg-surface p-5 shadow-1 sm:p-6" data-testid="radar">
      <p className="text-[13px] font-bold tracking-[0.04em] text-accent-soft-ink">YOUR OPPORTUNITY RADAR</p>
      <h2 id="h-radar" className="mt-1.5 text-[20px] font-[700] leading-[26px] tracking-[-0.02em] text-ink">
        <Link href={`/app/s/${o.slug}#why`} className="hover:underline hover:decoration-line-strong hover:underline-offset-4">
          {o.shortTitle}
        </Link>
      </h2>
      <p className="mt-0.5 text-[14px] text-ink-3">{ELIGIBILITY_LABEL[match.eligibility.state]}</p>

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className={cell}>
          <dt className={k}>MATCH</dt>
          <dd className={cn(v, match.score !== null && "text-accent-soft-ink")} data-testid="radar-match">
            {match.score === null ? "Can’t tell" : `${match.score}%`}
          </dd>
        </div>
        <div className={cell}>
          <dt className={k}>WHY</dt>
          <dd className={v}>
            {why.strengths.length} {why.strengths.length === 1 ? "match" : "matches"}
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
          <dd className={v}>{readiness.pct === null ? "–" : `${readiness.pct}%`}</dd>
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
        <span className="sr-only">{matchLabel(match)}. </span>A guide to fit and preparation, not a prediction.{" "}
        <Link href={`/app/s/${o.slug}#why`} className="font-semibold text-accent-soft-ink hover:underline">
          See why
        </Link>
      </p>
    </section>
  );
}
