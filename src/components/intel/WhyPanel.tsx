"use client";
import Link from "next/link";
import { ArrowRight, Check, CircleHelp, TriangleAlert } from "lucide-react";
import { MatchRing, type MatchReason } from "@/components/brand/MatchRing";
import { Button } from "@/components/ui/Button";
import { FillBar } from "@/components/ui/FillBar";
import { cn } from "@/lib/cn";
import { fitLabel, type OpportunityIntel, type Reason } from "@/lib/intel";
import { ELIGIBILITY_LABEL } from "@/lib/trust-glossary";
import { useRunAction } from "./useIntel";

export { ELIGIBILITY_LABEL };

const SOURCE: Record<Reason["source"], string> = { "your-profile": "from your profile", "official-source": "from the official page", providia: "Providia’s check" };

function Row({ tone, text, source }: { tone: "ok" | "warn" | "unknown"; text: string; source?: Reason["source"] }) {
  return (
    <li className="flex items-start gap-2.5 text-[15px] leading-[21px] text-ink-2">
      <span aria-hidden className={cn("mt-px grid size-[22px] shrink-0 place-items-center rounded-full", tone === "ok" ? "bg-accent-soft text-accent-soft-ink" : tone === "warn" ? "bg-warning-soft text-warning" : "bg-info-soft text-info")}>
        {tone === "ok" ? <Check className="size-3.5" strokeWidth={3} /> : tone === "warn" ? <TriangleAlert className="size-3.5" /> : <CircleHelp className="size-3.5" />}
      </span>
      <span><span>{text}</span>{source && <span className="sr-only"> ({SOURCE[source]})</span>}</span>
    </li>
  );
}

/**
 * Explainable opportunity intelligence. Numeric fit is preference alignment only: never eligibility,
 * award probability, hiring probability or an unexplained AI score.
 */
export function WhyPanel({ intel }: { intel: OpportunityIntel }) {
  const run = useRunAction();
  const { o, match, why, readiness, gaps, next, daysLeft, priority } = intel;
  const known = match.fit.factors.filter((f) => f.value !== "unknown").length;
  const blocks = gaps.filter((g) => g.severity !== "info" && g.category !== "profile" && g.category !== "deadline").slice(0, 4);
  const concerns = [...why.concerns.map((r) => ({ key: r.text, text: r.text, source: r.source })), ...blocks.map((g) => ({ key: g.id, text: g.label, source: g.source }))];
  const ringReasons: MatchReason[] = match.fit.factors
    .filter((factor) => factor.value !== "unknown")
    .slice(0, 5)
    .map((factor) => ({ label: factor.reason, status: factor.value === "match" ? "met" : "attention" }));

  return (
    <section id="why" aria-labelledby="why-h" className="scroll-mt-24 rounded-[22px] bg-surface p-[18px] shadow-1 lg:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="why-h" className="text-[17px] font-[650] text-ink">Why this fits you</h2>
        <p className="text-[15px] font-[650] text-accent-soft-ink" data-testid="why-fit">{fitLabel(match)}</p>
      </div>
      <p className="mt-1 text-[14px] leading-5 text-ink-3" data-testid="why-eligibility">
        {ELIGIBILITY_LABEL[match.eligibility.state]}
        {known > 0 && ` · fit based on ${known} of ${match.fit.factors.length} preference factors`}
      </p>
      {priority?.reasons[0] && <p className="mt-1 text-[14px] leading-5 text-ink-3">Priority: {priority.reasons[0]}</p>}

      {match.fit.score !== null && (
        <div className="mt-5 grid gap-5 rounded-[20px] border border-line bg-bg p-4 sm:grid-cols-[auto_1fr] sm:items-center sm:p-5">
          <MatchRing score={match.fit.score} label="fit" reasons={ringReasons} size="sm" />
          <div>
            <p className="text-[14px] font-bold text-ink">Preference fit, with the basis visible</p>
            <p className="mt-1 text-[13px] leading-5 text-ink-3">This percentage summarizes known preference factors only. It does not predict selection and it does not override eligibility.</p>
            <p className="mt-2 text-[13px] leading-5 text-ink-3">Coverage: {Math.round(match.fit.coverage * 100)}% of applicable preference weight is known.</p>
          </div>
        </div>
      )}

      {why.strengths.length > 0 && (
        <div className="mt-4"><h3 className="text-[13px] font-bold tracking-[0.03em] text-ink-3">WHAT LINES UP</h3><ul className="mt-2 flex flex-col gap-2">{why.strengths.map((r) => <Row key={r.text} tone="ok" text={r.text} source={r.source} />)}</ul></div>
      )}

      {concerns.length > 0 && (
        <div className="mt-4"><h3 className="text-[13px] font-bold tracking-[0.03em] text-ink-3">WHAT MAY BLOCK YOU</h3><ul className="mt-2 flex flex-col gap-2">{concerns.map((c) => <Row key={c.key} tone="warn" text={c.text} source={c.source} />)}</ul></div>
      )}

      {why.unknowns.length > 0 && (
        <div className="mt-4"><h3 className="text-[13px] font-bold tracking-[0.03em] text-ink-3">WE CAN’T CONFIRM YET</h3><ul className="mt-2 flex flex-col gap-2">{why.unknowns.map((r) => <Row key={r.text} tone="unknown" text={r.text} source={r.source} />)}</ul></div>
      )}

      <div className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
        <div>
          <p className="text-[13px] text-ink-3">Readiness</p>
          {readiness.pct === null ? <p className="mt-1 text-[15px] text-ink-2">No document list recorded from the official page</p> : <div className="mt-2 flex items-center gap-3"><FillBar value={readiness.pct / 100} label={`${o.shortTitle} readiness`} /><span className="tabular shrink-0 text-[13px] font-[600] text-ink-2" data-testid="why-readiness">{readiness.pct}% ready · {readiness.covered} of {readiness.total}</span></div>}
        </div>
        <div><p className="text-[13px] text-ink-3">Deadline</p><p className="tabular mt-1 text-[15px] font-[600] text-ink-2">{daysLeft < 0 ? "Closed" : daysLeft === 0 ? "Closes today" : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`}</p></div>
      </div>

      {next && (
        <div className="mt-4 flex flex-col gap-3 rounded-[16px] bg-surface-2 p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1"><p className="text-[13px] text-ink-3">Next best action</p><p className="mt-0.5 text-[16px] font-[600] leading-[22px] text-ink" data-testid="why-next">{next.action.label}</p><p className={cn("mt-0.5 text-[14px] leading-5", next.urgent ? "text-warning" : "text-ink-3")}>{next.reason}</p></div>
          <Button size="md" onClick={() => run(next.action, o)} iconRight={<ArrowRight aria-hidden className="size-4" />} className="shrink-0 max-sm:w-full">{next.action.external ? "Open official page" : "Go"}</Button>
        </div>
      )}

      <p className="mt-3 text-[13px] leading-[18px] text-ink-3">Eligibility uses the profile you supplied and listing evidence Providia has checked. Fit reflects stated preferences. Neither predicts the funding decision. <Link href="/app/me" className="font-semibold text-accent-soft-ink underline-offset-2 hover:underline">Update profile</Link></p>
    </section>
  );
}
