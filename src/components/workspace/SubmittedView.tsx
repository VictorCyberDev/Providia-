"use client";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { useCalmMotion } from "@/lib/motion";
import { actions, useStore, type State } from "@/lib/store";
import { npsDue, ws } from "./actions";
import { firstName, oppFor } from "./model";

const selUser = (s: State) => s.user;
const selApps = (s: State) => s.applications;
const selNpsAt = (s: State) => s.feedback.npsAskedAt;

/** 10.5 — restrained success: check draws in 300ms, ring pulses once, success haptic. No confetti. */
export function SubmittedView({ appId, onDone }: { appId: string; onDone: () => void }) {
  const user = useStore(selUser);
  const app = useStore(selApps).find((a) => a.id === appId);
  const npsAskedAt = useStore(selNpsAt);
  const calm = useCalmMotion();
  // Decide once, on arrival, whether NPS is due (n29: after a submitted application, max once per 90 days).
  const [showNps] = useState(() => npsDue(npsAskedAt));
  const [csat, setCsat] = useState<number | null>(app?.csat ?? null);
  const [nps, setNps] = useState<number | null>(null);
  const [npsDone, setNpsDone] = useState(false);
  const once = useRef(false);

  useEffect(() => {
    if (once.current) return;
    once.current = true;
    window.scrollTo({ top: 0 });
    haptic("success");
    const opp = app ? oppFor(app.oppId) : null;
    actions.notify({
      kind: "system",
      title: "We’ll remind you about a decision",
      body: `${opp?.shortTitle ?? "Your application"}: check for a decision in about 6 weeks.`,
      href: `/app/applications/${appId}`,
    });
  }, [app, appId]);

  const npsVisible = showNps && csat !== null && !npsDone;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-220px)] max-w-md flex-col gap-[18px] pt-6 lg:min-h-[640px]">
      <div className="flex-1" />
      <div className="flex flex-col items-center gap-4 text-center">
        <motion.span
          className="grid size-24 place-items-center rounded-full bg-accent-soft text-accent-soft-ink shadow-[0_0_0_14px_color-mix(in_srgb,var(--pv-accent)_7%,transparent)]"
          initial={calm ? false : { scale: 0.9 }}
          animate={calm ? undefined : { scale: [0.9, 1.06, 1] }}
          transition={{ duration: 0.5, ease: [0.3, 0, 0, 1] }}
        >
          <svg viewBox="0 0 24 24" className="size-[46px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <motion.path d="M20 6 9 17l-5-5" initial={calm ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3, ease: "easeOut", delay: 0.1 }} />
          </svg>
        </motion.span>
        <div className="space-y-2.5">
          <h1 className="text-balance text-[28px] font-[720] leading-[33px] tracking-[-0.03em] text-ink" tabIndex={-1}>
            Marked as submitted
          </h1>
          <p className="text-pretty text-[16px] leading-[23px] text-ink-3">Good luck, {firstName(user?.fullName)}. We’ll remind you to check for a decision in about 6 weeks.</p>
        </div>
      </div>
      <div className="flex-1" />

      {!npsVisible && (
        <fieldset className="rounded-[20px] bg-surface p-4 shadow-1">
          <legend className="sr-only">How easy was this application?</legend>
          <p aria-hidden className="mb-3 text-[15px] font-[650] text-ink">
            How easy was this application?
          </p>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={csat === n}
                aria-label={`${n} of 5${n === 1 ? ", very hard" : n === 5 ? ", very easy" : ""}`}
                onClick={() => {
                  haptic("select");
                  setCsat(n);
                  ws.setCsat(appId, n);
                  if (showNps) ws.markNpsAsked();
                }}
                className={cn("h-11 rounded-sm text-[16px] font-[650] transition-[background-color,transform] active:scale-[0.97]", csat === n ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink hover:bg-surface-3")}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="mt-3 flex justify-between text-[12px] text-ink-3" aria-hidden>
            <span>Very hard</span>
            <span>Very easy</span>
          </div>
          {csat !== null && <p className="mt-3 text-[13px] text-ink-3" role="status">Thanks — that helps us make the next one easier.</p>}
        </fieldset>
      )}

      {npsVisible && (
        <fieldset className="rounded-[20px] bg-surface p-4 shadow-1">
          <legend className="sr-only">How likely are you to recommend Providia to a friend?</legend>
          <p aria-hidden className="mb-3 text-[15px] font-[650] text-ink">
            How likely are you to recommend Providia to a friend?
          </p>
          <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-11">
            {Array.from({ length: 11 }, (_, n) => (
              <button
                key={n}
                type="button"
                aria-pressed={nps === n}
                aria-label={`${n} of 10`}
                onClick={() => {
                  haptic("select");
                  setNps(n);
                }}
                className={cn("h-11 rounded-sm text-[15px] font-[650] tabular transition-[background-color,transform] active:scale-[0.97]", nps === n ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink hover:bg-surface-3")}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="mt-3 flex justify-between text-[12px] text-ink-3" aria-hidden>
            <span>0 · Not likely</span>
            <span>10 · Very likely</span>
          </div>
          <div className="mt-4 flex gap-2">
            <Button variant="quiet" size="md" className="flex-1" onClick={() => setNpsDone(true)}>
              Skip
            </Button>
            <Button
              size="md"
              className="flex-1"
              disabled={nps === null}
              onClick={() => {
                if (nps !== null) ws.setNps(nps);
                setNpsDone(true);
              }}
            >
              Submit
            </Button>
          </div>
        </fieldset>
      )}

      <div className="flex flex-col gap-2 pb-2">
        <Button block href="/app">
          Back to Home
        </Button>
        <Button variant="text" size="md" block onClick={onDone}>
          View this application
        </Button>
      </div>
    </div>
  );
}
