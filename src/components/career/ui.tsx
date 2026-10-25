import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { Level, ReadinessLabel } from "@/domain/career/types";
import { Chip } from "@/components/learn/ui";

/**
 * Small server-rendered building blocks for Career Intelligence. No client components: everything works without JavaScript, which keeps the
 * career pages light. The visual language is shared with Learn (cards on a surface, soft chips, large type).
 */
export { BackendOff, Chip, Notice, ProgressBar, SignInPrompt, btn } from "@/components/learn/ui";

const LEVEL_TONE: Record<Level, "neutral" | "accent" | "warning"> = { unknown: "neutral", exposed: "warning", learning: "neutral", practised: "neutral", assessed: "accent", demonstrated: "accent", validated: "accent" };

/** A level badge. The label always says the level in words: colour is never the only signal. */
export function LevelBadge({ level, label }: { level: Level; label: string }) {
  return <Chip tone={LEVEL_TONE[level]}>{label}</Chip>;
}

const LABEL_TONE: Record<ReadinessLabel, string> = {
  Ready: "bg-accent-soft text-accent-soft-ink",
  Building: "bg-surface-2 text-ink",
  "Needs Evidence": "bg-warning-soft text-warning",
  "Missing Skill": "bg-danger-soft text-danger",
};
export function ReadinessChip({ label, large = false }: { label: ReadinessLabel; large?: boolean }) {
  return <span className={cn("inline-flex items-center rounded-full font-bold leading-none", large ? "h-9 px-4 text-[17px]" : "h-6 px-2.5 text-[12px]", LABEL_TONE[label])}>{label}</span>;
}

export function Section({ id, title, intro, children, className }: { id: string; title: string; intro?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn("flex scroll-mt-20 flex-col gap-4", className)}>
      <div>
        <h2 id={id} className="text-[22px] font-bold tracking-[-0.02em] text-ink">{title}</h2>
        {intro && <p className="mt-1 max-w-2xl text-[15px] leading-6 text-ink-3">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

export const Card = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("rounded-lg bg-surface p-5 shadow-1", className)}>{children}</div>;

export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const field = "min-h-12 w-full rounded-[12px] border border-line bg-surface px-3.5 text-[16px] text-ink placeholder:text-ink-3";
export const labelCls = "text-[14px] font-semibold text-ink";
