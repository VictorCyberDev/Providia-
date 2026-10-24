"use client";
import { FREE_LETTERS_PER_MONTH } from "./model";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, FileSignature } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { SectionLabel, SubHeader } from "@/components/workspace/ui";
import { RefereeHelpers } from "./RefereeHelpers";

const CHECKLIST = [
  "The programme name, what it’s for, and the deadline",
  "How to submit: the official portal or email from the listing",
  "Your CGPA and latest result slip or transcript",
  "Two or three moments they saw first-hand",
  "What the programme looks for (from the official listing)",
  "A polite ask, at least 5 days before the deadline",
];

/** 14.6 — Locked feature, calm upsell. The free alternative (a checklist) is always offered (n28). */
export function LetterUpsell({ back, helperInput, hasDraft, limitReached = false }: { back: string; helperInput: Record<string, string>; hasDraft: boolean; limitReached?: boolean }) {
  const router = useRouter();
  const [done, setDone] = useState<number[]>([]);
  return (
    <div className="mx-auto max-w-xl">
      <SubHeader title="Recommendation letter" back={back} />
      <div className="flex flex-col gap-5">
        <section className="rounded-lg bg-surface p-5 shadow-1" aria-labelledby="plus-h">
          <span className="mb-4 grid size-12 place-items-center rounded-[14px] bg-gold-soft text-gold">
            <FileSignature aria-hidden className="size-6" strokeWidth={1.8} />
          </span>
          <h2 id="plus-h" className="text-[22px] font-bold leading-7 tracking-[-0.02em] text-ink">
            {limitReached ? `You’ve used this month’s ${FREE_LETTERS_PER_MONTH} free letters` : "Letters are part of Plus"}
          </h2>
          <p className="mt-2 text-[15px] leading-[21px] text-ink-3">
            {limitReached
              ? "Your free letters come back on the 1st of next month. Plus has no monthly limit on letters, and they can use your university’s official letterhead."
              : "Build a draft your referee can edit and sign, with version history and a private share link."}
          </p>
          {hasDraft && <p className="mt-2 text-[14px] leading-5 text-ink-2">Your saved draft is kept. It opens again on Plus.</p>}
          <div className="mt-5 flex flex-col gap-2">
            <Button block href="/app/plan">
              See Plus
            </Button>
            <Button variant="text" block onClick={() => router.push(back)}>
              Not now
            </Button>
          </div>
        </section>

        <section className="space-y-2" aria-labelledby="free-h">
          <SectionLabel id="free-h">Free checklist</SectionLabel>
          <div className="rounded-lg bg-surface p-5 shadow-1">
            <p className="text-[15px] leading-[21px] text-ink-2">On Free you can still ask your referee directly. Here’s a free checklist of what to send them.</p>
            <ul className="mt-4 space-y-1">
              {CHECKLIST.map((c, i) => {
                const on = done.includes(i);
                return (
                  <li key={c}>
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
                      <input type="checkbox" className="peer sr-only" checked={on} onChange={() => setDone(on ? done.filter((x) => x !== i) : [...done, i])} />
                      <span
                        aria-hidden
                        className={cn(
                          "mt-px grid size-[22px] shrink-0 place-items-center rounded-full transition-colors peer-focus-visible:ring-[3px] peer-focus-visible:ring-focus",
                          on ? "bg-accent text-accent-ink" : "shadow-[inset_0_0_0_1.5px_var(--pv-line-strong)]",
                        )}
                      >
                        {on && <Check className="size-3.5" strokeWidth={2.6} />}
                      </span>
                      <span className={cn("text-[15px] leading-[21px]", on ? "text-ink-3 line-through" : "text-ink")}>{c}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 border-t border-line pt-4">
              <p className="mb-3 text-[14px] font-semibold text-ink">Need help asking?</p>
              <RefereeHelpers input={helperInput} />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
