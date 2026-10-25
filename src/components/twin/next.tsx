"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { UrgencyChip } from "@/components/ui/UrgencyChip";
import { PRECEDENCE, type TwinAction, type TwinNext } from "@/domain/twin";
import { haptic } from "@/lib/haptics";
import { actions } from "@/lib/store";
import { cn } from "@/lib/cn";

/**
 * The one next action, with the reasons its module gave, and the queue behind it. It decides nothing: `TwinNext` was chosen by the
 * precedence in src/domain/twin/actions.ts. Starting an application creates it in the learner's own store (a client action, like on the
 * Launch page); nothing is ever submitted for the learner.
 */
function useRunner() {
  const router = useRouter();
  return (a: TwinAction) => {
    haptic("tap");
    if (a.run?.type === "start-application") {
      const id = actions.startApplication(a.run.oppId);
      router.push(a.run.then === "statement" ? `/app/applications/${id}/statement` : `/app/applications/${id}`);
    } else if (a.href && a.external) window.open(a.href, "_blank", "noopener,noreferrer");
    else if (a.href) router.push(a.href);
  };
}

function Reasons({ a }: { a: TwinAction }) {
  if (!a.because.length) return null;
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] leading-5 text-ink-2">
      {a.because.map((r, i) => (
        <li key={i}>{r}</li>
      ))}
    </ul>
  );
}

function Cta({ a, run, primary }: { a: TwinAction; run: (a: TwinAction) => void; primary?: boolean }) {
  if (!a.run && !a.href) return null;
  if (a.run || a.external) {
    return (
      <Button size={primary ? "md" : "sm"} variant={primary ? "primary" : "secondary"} onClick={() => run(a)} iconRight={primary ? <ArrowRight aria-hidden className="size-4" /> : undefined} className={cn(primary && "max-sm:w-full")}>
        {a.cta}
      </Button>
    );
  }
  return (
    <Button size={primary ? "md" : "sm"} variant={primary ? "primary" : "secondary"} href={a.href!} iconRight={primary ? <ArrowRight aria-hidden className="size-4" /> : undefined} className={cn(primary && "max-sm:w-full")}>
      {a.cta}
    </Button>
  );
}

export function NextActionCard({ next, detail }: { next: TwinNext; detail?: boolean }) {
  const run = useRunner();
  const p = next.primary;
  return (
    <section aria-labelledby="next-h" data-testid="twin-next" data-tier={p?.tierId ?? "none"} className="rounded-xl bg-surface p-5 shadow-2 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="next-h" className="pv-eyebrow">
          Your next step
        </h2>
        {p && <Badge tone={p.urgent ? "warning" : "neutral"}>{p.tierLabel}</Badge>}
        {p && p.daysLeft !== null && p.tier <= 3 && <UrgencyChip days={p.daysLeft} />}
      </div>
      {p ? (
        <>
          <p className="mt-2 text-[22px] font-[700] leading-[28px] tracking-[-0.02em] text-ink" data-testid="twin-next-title">
            {p.title}
          </p>
          <Reasons a={p} />
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Cta a={p} run={run} primary />
            <p className="pv-meta">
              Chosen from {next.considered} possible {next.considered === 1 ? "step" : "steps"} by the rule “{p.tierLabel.toLowerCase()}”.{" "}
              <Link href="/app/twin#how" className="font-[600] text-accent-soft-ink hover:underline">
                How this is decided
              </Link>
            </p>
          </div>
          {next.queue.length > 0 && (
            <details className="mt-5 border-t border-line pt-4" data-testid="twin-queue">
              <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-[600] text-accent-soft-ink">After that ({next.queue.length})</summary>
              <ul className="mt-2 divide-y divide-line">
                {next.queue.slice(0, detail ? 6 : 3).map((a) => (
                  <li key={a.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="min-w-0">
                      <span className="block text-[15px] font-[600] leading-5 text-ink">{a.title}</span>
                      <span className="pv-meta block">{a.tierLabel}</span>
                    </span>
                    <span className="shrink-0">
                      <Cta a={a} run={run} />
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <div className="mt-2">
          <p className="text-[20px] font-[700] leading-[26px] tracking-[-0.02em] text-ink" data-testid="twin-next-title">
            Nothing needs your attention
          </p>
          <p className="mt-1 text-[15px] leading-[21px] text-ink-3">{next.idle}</p>
          <div className="mt-4">
            <Button size="md" href="/app/explore" className="max-sm:w-full">
              Explore opportunities
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

const TIER_MEANING: Record<(typeof PRECEDENCE)[number]["id"], string> = {
  "deadline-critical": "A started application whose next step is due within that step's usual lead time. Referees need about a week, a statement a few sittings, documents a few days.",
  blocking: "Missing profile facts that stop anything being matched, facts needed to check eligibility for something you saved, or a prerequisite skill that unlocks it.",
  "in-flight": "The next step of an application you already started, or interview practice after you submitted something whose process includes one.",
  "ready-to-apply": "A qualified opportunity you have not started, or a saved one you can start now.",
  "getting-qualified": "The skill step that unlocks a saved or almost-qualified opportunity.",
  learning: "A course you are already part-way through, resumed where you left off.",
  goal: "The gap to your primary career goal, or choosing one.",
  explore: "Practising interviews, looking for openings, or saving something to plan against.",
  "check-source": "A fact the official source does not state. Providia points you to the page; it does not guess.",
};

/** The precedence, in words, so the rule behind "your next step" can be read and challenged. */
export function PrecedenceTable() {
  return (
    <ol className="divide-y divide-line" data-testid="precedence">
      {PRECEDENCE.map((t, i) => (
        <li key={t.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          <span aria-hidden className="tabular grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-[13px] font-[650] text-ink-2">
            {i + 1}
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] font-[650] text-ink">{t.label}</span>
            <span className="pv-meta block">{TIER_MEANING[t.id]}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
