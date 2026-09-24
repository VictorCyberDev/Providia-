import { Clock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { daysUntil } from "@/lib/format";
import { DEMO_TODAY } from "@/data";

/** Factual amber countdown. Never red, never pulsing — urgency is not manufactured. */
export function DeadlineChip({ deadline, className }: { deadline: string; className?: string }) {
  const d = daysUntil(deadline, new Date(DEMO_TODAY + "T00:00:00Z"));
  const text = d < 0 ? "Closed" : d === 0 ? "Closes today" : d === 1 ? "1 day left" : `${d} days left`;
  return (
    <Badge tone={d < 0 ? "neutral" : "warning"} icon={<Clock aria-hidden />} className={className}>
      <span className="tabular">{text}</span>
    </Badge>
  );
}

export function daysLeft(deadline: string): number {
  return daysUntil(deadline, new Date(DEMO_TODAY + "T00:00:00Z"));
}

/** Plain-text countdown for quiet meta lines. Amber (never red) inside two weeks. */
export function DeadlineText({ deadline, className }: { deadline: string; className?: string }) {
  const d = daysLeft(deadline);
  const text = d < 0 ? "Closed" : d === 0 ? "Closes today" : d === 1 ? "1 day left" : `${d} days left`;
  const soon = d >= 0 && d <= 14;
  return (
    <span className={`tabular inline-flex items-center gap-1 ${soon ? "font-[600] text-warning" : "text-ink-3"} ${className ?? ""}`}>
      {soon && <Clock aria-hidden className="size-3.5" strokeWidth={2.2} />}
      {text}
    </span>
  );
}
