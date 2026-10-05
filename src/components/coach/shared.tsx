"use client";
import { Gem } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { getOpportunity } from "@/data";
import type { ScholarshipCtx } from "@/lib/aiCoach";
import { useStore, type State } from "@/lib/store";

const selPlus = (s: State) => s.plan.tier === "plus";
export const usePlus = () => useStore(selPlus);

/** What the AI should know about the scholarship being prepared for. */
export function scholarshipCtx(oppId: string | null | undefined): ScholarshipCtx | null {
  const o = oppId ? getOpportunity(oppId) : undefined;
  if (!o) return null;
  const needs = o.requirements.map((r) => r.label).filter(Boolean).slice(0, 8).join("; ");
  return {
    title: o.title,
    provider: o.provider,
    summary: [o.summary, o.amountText, o.article?.whoFor?.join("; ")].filter(Boolean).join(" "),
    criteria: [o.article?.tips, needs && `Requirements: ${needs}`, o.statementPrompt?.prompt && `Essay prompt: ${o.statementPrompt.prompt}`].filter(Boolean).join(" "),
  };
}

/** Shown when a Free account has used this month's allowance for a feature. */
export function CoachUpsell({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-gold-soft p-4" data-testid="coach-upsell">
      <p className="flex items-center gap-2 text-[16px] font-[650] text-ink">
        <Gem aria-hidden className="size-[18px]" strokeWidth={1.8} /> {title}
      </p>
      <p className="text-[15px] leading-[22px] text-ink-2">{body}</p>
      <Button href="/app/plan" block>
        Upgrade to Plus
      </Button>
    </div>
  );
}
