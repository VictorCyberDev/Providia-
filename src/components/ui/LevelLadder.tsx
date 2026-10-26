import { cn } from "@/lib/cn";

/** The evidence levels in order (src/domain/career/types.ts). Unknown has no segment: nothing recorded is an empty ladder. */
const STEPS = ["exposed", "learning", "practised", "assessed", "demonstrated", "validated"] as const;
const LABEL: Record<string, string> = { unknown: "No evidence", exposed: "Claimed", learning: "Learning", practised: "Practised", assessed: "Assessed", demonstrated: "Demonstrated", validated: "Validated" };

/**
 * Where one skill stands, as a six-step ladder: filled steps are the level reached, the outlined step is the target. The level is also
 * written as a word (by this component's accessible name and by callers), so colour and position are never the only signal.
 */
export function LevelLadder({ level, target, className }: { level: string; target?: string; className?: string }) {
  const reached = STEPS.indexOf(level as (typeof STEPS)[number]) + 1; // unknown -> 0
  const goal = target ? STEPS.indexOf(target as (typeof STEPS)[number]) + 1 : 0;
  const name = `${LABEL[level] ?? "No evidence"}${target ? `. Target: ${LABEL[target] ?? target}.` : ""}`;
  return (
    <span role="img" aria-label={name} className={cn("inline-flex items-center gap-[3px]", className)}>
      {STEPS.map((s, i) => (
        <span key={s} aria-hidden className={cn("relative h-1.5 w-5 overflow-hidden rounded-full bg-[var(--pv-level-track)]", goal === i + 1 && "ring-1 ring-offset-1 ring-[var(--pv-level-target)] ring-offset-[var(--pv-surface)]")}>
          <span data-on={i < reached ? "true" : "false"} className="pv-seg absolute inset-0 rounded-full bg-[var(--pv-level-fill)]" />
        </span>
      ))}
    </span>
  );
}

export const levelWord = (level: string): string => LABEL[level] ?? level;
