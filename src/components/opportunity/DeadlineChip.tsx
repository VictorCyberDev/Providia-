import { Clock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { daysUntil } from "@/lib/format";
import { DEMO_TODAY } from "@/data";

export type OpportunityLocale = "fr" | "es" | "pt";

function deadlineText(deadline: string, locale?: OpportunityLocale, rollingIntake = false, deadlineUnconfirmed = false) {
  if (!deadline) {
    if (rollingIntake) {
      return locale === "fr" ? "Candidatures en continu" : locale === "es" ? "Convocatoria continua" : locale === "pt" ? "Inscrições contínuas" : "Rolling intake · no fixed deadline";
    }
    return locale === "fr" ? "Date limite non confirmée" : locale === "es" ? "Fecha límite sin confirmar" : locale === "pt" ? "Prazo não confirmado" : deadlineUnconfirmed ? "Deadline not confirmed" : "Deadline not published";
  }
  const d = daysUntil(deadline, new Date(DEMO_TODAY + "T00:00:00Z"));
  if (locale === "fr") return d < 0 ? "Clôturé" : d === 0 ? "Clôture aujourd’hui" : d === 1 ? "1 jour restant" : `${d} jours restants`;
  if (locale === "es") return d < 0 ? "Cerrada" : d === 0 ? "Cierra hoy" : d === 1 ? "1 día restante" : `${d} días restantes`;
  if (locale === "pt") return d < 0 ? "Encerrada" : d === 0 ? "Encerra hoje" : d === 1 ? "1 dia restante" : `${d} dias restantes`;
  return d < 0 ? "Closed" : d === 0 ? "Closes today" : d === 1 ? "1 day left" : `${d} days left`;
}

/** A missing date is not treated as a rolling intake unless the provider explicitly confirms it. */
export function DeadlineChip({ deadline, rollingIntake = false, deadlineUnconfirmed = false, className, locale }: { deadline: string; rollingIntake?: boolean; deadlineUnconfirmed?: boolean; className?: string; locale?: OpportunityLocale }) {
  if (!deadline) return <Badge tone="neutral" icon={<Clock aria-hidden />} className={className}>{deadlineText(deadline, locale, rollingIntake, deadlineUnconfirmed)}</Badge>;
  const d = daysUntil(deadline, new Date(DEMO_TODAY + "T00:00:00Z"));
  return (
    <Badge tone={d < 0 ? "neutral" : "warning"} icon={<Clock aria-hidden />} className={className}>
      <span className="tabular">{deadlineText(deadline, locale, rollingIntake, deadlineUnconfirmed)}</span>
    </Badge>
  );
}

export function daysLeft(deadline: string): number {
  return deadline ? daysUntil(deadline, new Date(DEMO_TODAY + "T00:00:00Z")) : Number.POSITIVE_INFINITY;
}

/** Plain-text countdown for quiet meta lines. */
export function DeadlineText({ deadline, rollingIntake = false, deadlineUnconfirmed = false, className, locale }: { deadline: string; rollingIntake?: boolean; deadlineUnconfirmed?: boolean; className?: string; locale?: OpportunityLocale }) {
  const d = deadline ? daysLeft(deadline) : Number.POSITIVE_INFINITY;
  const soon = d >= 0 && d <= 14;
  return (
    <span className={`tabular inline-flex items-center gap-1 ${soon ? "font-[600] text-warning" : "text-ink-3"} ${className ?? ""}`}>
      {soon && <Clock aria-hidden className="size-3.5" strokeWidth={2.2} />}
      {deadlineText(deadline, locale, rollingIntake, deadlineUnconfirmed)}
    </span>
  );
}
