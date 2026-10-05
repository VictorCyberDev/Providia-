"use client";
import { useState } from "react";
import { ClipboardCheck, Quote } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { AiLabel, Cue } from "@/components/workspace/ui";
import { AI_ON } from "@/lib/config";
import { COACH_ERRORS, statementCheck, type StatementCheck as Check } from "@/lib/aiCoach";
import { cn } from "@/lib/cn";
import { useStore, type State } from "@/lib/store";
import { CoachUpsell, scholarshipCtx, usePlus } from "./shared";
import { track } from "@/lib/analytics";

const selApps = (s: State) => s.applications;
const MIN_WORDS = 80;

/** "Check it like a panel would": the statement scored against what selection panels look for, with fixes in priority order. */
export function StatementCheck({ appId, text, prompt, words }: { appId: string; text: string; prompt: string; words: number }) {
  const apps = useStore(selApps);
  const plus = usePlus();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ check: Check; for: string } | null>(null);
  const [upsell, setUpsell] = useState(false);
  if (!AI_ON) return null;
  const count = text.trim() ? text.trim().split(/\s+/).length : 0;
  const oppId = apps.find((a) => a.id === appId)?.oppId;
  const stale = result && result.for !== text;

  const run = async () => {
    setBusy(true);
    const r = await statementCheck(`st_${appId}`, scholarshipCtx(oppId), text, prompt, words);
    setBusy(false);
    if (!r.ok) return r.reason === "free-feature" ? setUpsell(true) : toast(COACH_ERRORS[r.reason] ?? COACH_ERRORS.busy!, { tone: "error" });
    track("statement_check");
    setResult({ check: r.data, for: text });
  };

  return (
    <section className="flex flex-col gap-3" aria-label="Statement check">
      {upsell ? (
        <CoachUpsell title="You’ve used this month’s free statement check" body="Free accounts can check one statement a month (as many times as you like). Plus checks every statement, any time." />
      ) : (
        <div className="flex flex-col gap-2 rounded-lg bg-surface-2 p-4">
          <p className="flex items-center gap-2 text-[16px] font-[650] text-ink">
            <ClipboardCheck aria-hidden className="size-[18px]" strokeWidth={1.8} /> Check it like a panel would
          </p>
          <p className="text-[14px] leading-5 text-ink-3">
            Scores your statement on what selection panels look for, quotes your best line, and lists what to fix first. It never rewrites your words.
            {plus ? "" : " Free: 1 statement a month (re-check it as often as you like)."}
          </p>
          <Button size="md" variant={result && !stale ? "secondary" : "primary"} loading={busy} disabled={count < MIN_WORDS || (!!result && !stale)} onClick={() => void run()}>
            {count < MIN_WORDS ? `Write at least ${MIN_WORDS} words to check` : result && !stale ? "Checked" : result ? "Check again" : "Check my statement"}
          </Button>
        </div>
      )}

      {result && (
        <div className={cn("flex flex-col gap-3 rounded-lg bg-surface p-[18px] shadow-[inset_0_0_0_1.5px_var(--pv-info)]", stale && "opacity-70")} data-testid="statement-check">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[16px] font-[650] text-ink">Panel check</h3>
            <AiLabel />
          </div>
          {result.check.overall && <p className="text-[15px] leading-[22px] text-ink-2">{result.check.overall}</p>}
          <ul className="flex flex-col divide-y divide-line">
            {result.check.criteria.map((c) => (
              <li key={c.name} className="py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[15px] font-semibold text-ink">{c.name}</span>
                  <span className="tabular text-[14px] font-semibold text-ink-2" aria-label={`${c.score} out of 5`}>
                    {c.score}/5
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                  <span className={cn("block h-full rounded-full", c.score >= 4 ? "bg-accent" : c.score === 3 ? "bg-info" : "bg-warning")} style={{ width: `${c.score * 20}%` }} />
                </div>
                {c.comment && <p className="mt-1.5 text-[14px] leading-5 text-ink-3">{c.comment}</p>}
              </li>
            ))}
          </ul>
          {result.check.strongest && (
            <Cue tone="accent" icon={<Quote aria-hidden />}>
              <b>Your strongest line:</b> {result.check.strongest}
            </Cue>
          )}
          {result.check.fixes.length > 0 && (
            <div>
              <p className="text-[14px] font-semibold text-ink">Fix these first</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-[15px] leading-[22px] text-ink-2">
                {result.check.fixes.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ol>
            </div>
          )}
          {stale && <p className="text-[13px] text-ink-3">You’ve edited since this check.</p>}
        </div>
      )}
    </section>
  );
}
