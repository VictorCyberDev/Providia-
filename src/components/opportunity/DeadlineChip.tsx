import { Clock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { daysUntil } from "@/lib/format";
import { DEMO_TODAY, type Opportunity } from "@/data";

/** Factual amber countdown. Never red, never pulsing — urgency is not manufactured. */
export function DeadlineChip({ deadline, className }: { deadline: string; className?: string }) {
  const d = daysUntil(deadline, new Date(DEMO_TODAY + "T00:00:00Z"));
  const text = d < 0 ? "Expired" : d === 0 ? "Closes today" : d === 1 ? "1 day left" : `${d} days left`;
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
  const text = d < 0 ? "Expired" : d === 0 ? "Closes today" : d === 1 ? "1 day left" : `${d} days left`;
  const soon = d >= 0 && d <= 14;
  return (
    <span className={`tabular inline-flex items-center gap-1 ${soon ? "font-[600] text-warning" : "text-ink-3"} ${className ?? ""}`}>
      {soon && <Clock aria-hidden className="size-3.5" strokeWidth={2.2} />}
      {text}
    </span>
  );
}


export type ApplicationState = "active" | "closing-soon" | "closes-today" | "upcoming" | "expired" | "verify";

export function getApplicationState(opportunity: Pick<Opportunity, "opens" | "deadline" | "verification">): ApplicationState {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(opportunity.deadline || "")) return "verify";
  const days = daysUntil(opportunity.deadline, new Date(DEMO_TODAY + "T00:00:00Z"));
  if (days < 0) return "expired";
  if (opportunity.opens && opportunity.opens > DEMO_TODAY) return "upcoming";
  if (opportunity.verification?.deadline?.status !== "confirmed") return "verify";
  if (days === 0) return "closes-today";
  if (days <= 14) return "closing-soon";
  return "active";
}

const STATUS_LABEL: Record<ApplicationState, string> = {
  active: "Active",
  "closing-soon": "Closing soon",
  "closes-today": "Closes today",
  upcoming: "Upcoming",
  expired: "Expired",
  verify: "Verify status",
};

const STATUS_CLASS: Record<ApplicationState, string> = {
  active: "bg-accent-soft text-accent-soft-ink",
  "closing-soon": "bg-surface-2 text-warning",
  "closes-today": "bg-surface-2 text-warning",
  upcoming: "bg-surface-2 text-ink-2",
  expired: "bg-surface-2 text-ink-3",
  verify: "bg-surface-2 text-ink-3",
};

export function ApplicationStatusChip({ opportunity, className }: {
  opportunity: Pick<Opportunity, "opens" | "deadline" | "verification">;
  className?: string;
}) {
  const state = getApplicationState(opportunity);
  return (
    <span role="status" className={`inline-flex min-h-6 items-center rounded-full px-2.5 py-1 text-[12px] font-semibold ${STATUS_CLASS[state]} ${className ?? ""}`}>
      {STATUS_LABEL[state]}
    </span>
  );
}
