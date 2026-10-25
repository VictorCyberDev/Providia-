import { Clock } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * How near a stated closing date is. Three steps (calm, soon, now), all amber at most: urgency is factual and never red, never pulsing.
 * The words carry the meaning ("3 days left"); the icon and tint only reinforce it. A missing date says so; it is never placed as "far away".
 */
export function urgencyOf(days: number | null): "unknown" | "calm" | "soon" | "now" {
  if (days === null) return "unknown";
  return days <= 3 ? "now" : days <= 14 ? "soon" : "calm";
}

export function daysText(days: number | null): string {
  if (days === null) return "No closing date stated";
  if (days < 0) return "Closed";
  if (days === 0) return "Closes today";
  return days === 1 ? "1 day left" : `${days} days left`;
}

export function UrgencyChip({ days, className }: { days: number | null; className?: string }) {
  const u = urgencyOf(days);
  return (
    <span
      data-urgency={u}
      className={cn(
        "tabular inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px] font-[650] leading-none",
        u === "now" && "bg-[var(--pv-urgency-now-bg)] text-[var(--pv-urgency-now-ink)]",
        u === "soon" && "bg-[var(--pv-urgency-soon-bg)] text-[var(--pv-urgency-soon-ink)]",
        (u === "calm" || u === "unknown") && "bg-surface-2 text-ink-2",
        className,
      )}
    >
      {(u === "soon" || u === "now") && <Clock aria-hidden className="size-3" strokeWidth={2.4} />}
      {daysText(days)}
    </span>
  );
}
