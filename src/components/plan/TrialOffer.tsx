"use client";
import { useState } from "react";
import { Gem, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { track } from "@/lib/analytics";
import { useStore, type State } from "@/lib/store";
import { startPlusTrial } from "@/lib/sync";

const selAvailable = (s: State) => s.plan.tier === "free" && s.plan.trialUsed === false;
const selSaved = (s: State) => s.saved.length + s.applications.length;
const DISMISS = "pv:trial-card-dismissed";

const TRIAL_REFUSED: Record<string, string> = {
  used: "You’ve already used your free trial.",
  "already-plus": "You already have Plus.",
  "network-used": "A free trial has already been used on this network. You can still get Plus from the Plan page.",
};

/** True when this account can still start the one-time 7-day Plus trial (the server has confirmed it). */
export const useTrialAvailable = () => useStore(selAvailable);

/** Whether the Home trial card would show right now. Home shows ONE banner at a time, so it asks before deciding what to render. */
export function useTrialCardWanted(): boolean {
  const available = useStore(selAvailable);
  const saved = useStore(selSaved);
  const [dismissed] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(DISMISS) === "1";
    } catch {
      return false;
    }
  });
  return available && saved >= 1 && !dismissed;
}

export function useStartTrial() {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    track("trial_start");
    const r = await startPlusTrial();
    setBusy(false);
    toast(r.ok ? "Plus is on for 7 days. The monthly limits are lifted, enjoy." : (TRIAL_REFUSED[r.reason ?? ""] ?? "Couldn’t start the trial. Try again."), r.ok ? undefined : { tone: "error" });
    return r.ok;
  };
  return { busy, start };
}

/** Home card: offered once someone has saved a scholarship (they've seen the value), until dismissed. */
export function TrialCard() {
  const available = useTrialAvailable();
  const saved = useStore(selSaved);
  const { busy, start } = useStartTrial();
  const [hidden, setHidden] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(DISMISS) === "1";
    } catch {
      return false;
    }
  });
  if (!available || saved < 1 || hidden) return null;
  return (
    <section aria-labelledby="h-trial" className="relative flex flex-col gap-3 rounded-xl bg-gold-soft p-5 sm:p-6" data-testid="trial-card">
      <button
        type="button"
        aria-label="Not now"
        className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-ink-3 hover:bg-surface/60"
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem(DISMISS, "1");
          } catch {
            /* private mode */
          }
        }}
      >
        <X aria-hidden className="size-[18px]" />
      </button>
      <p id="h-trial" className="flex items-center gap-2 pr-10 text-[18px] font-[680] text-ink">
        <Gem aria-hidden className="size-5" strokeWidth={1.8} /> Try Plus free for 7 days
      </p>
      <p className="text-[15px] leading-[22px] text-ink-2">
        No monthly limit on letters (on your university’s letterhead), AI drafts, interview practice and statement checks, plus extra deadline reminders and no ads. A daily AI allowance still applies. No card needed; it simply ends after 7 days.
      </p>
      <Button className="self-start" loading={busy} onClick={() => void start()}>
        Start my free week
      </Button>
    </section>
  );
}
