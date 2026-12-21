import { CalendarCheck, CalendarClock, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { DEMO_TODAY, type Trust } from "@/data";
import { recencyOf } from "@/lib/recency";
import { TRUST_TERMS } from "@/lib/trust-glossary";

/**
 * Check-date states always pair icon + label, never colour alone. Red is reserved for Warning.
 * The legacy `trust` field only decides Warning. Everything else is a recency statement ("Checked 3 days ago")
 * derived from `lastVerified`; nothing here says "Verified".
 */
export function TrustBadge({ trust, lastVerified, className }: { trust: Trust; lastVerified?: string; className?: string }) {
  if (trust === "warning")
    return (
      <Badge tone="danger" icon={<TriangleAlert aria-hidden />} className={className}>
        {TRUST_TERMS.warning.label}
      </Badge>
    );
  const r = recencyOf(lastVerified, DEMO_TODAY);
  return (
    <Badge tone={r.state === "recent" ? "accent" : "neutral"} icon={r.state === "recent" ? <CalendarCheck aria-hidden /> : <CalendarClock aria-hidden />} className={className}>
      {r.label}
    </Badge>
  );
}

/** Quiet inline check-date mark for dense lists: icon + short phrase, no pill. Warning keeps its red badge. */
export function TrustMark({ trust, lastVerified, className, locale }: { trust: Trust; lastVerified?: string; className?: string; locale?: "fr" | "es" | "pt" }) {
  if (trust === "warning") return <TrustBadge trust="warning" className={className} />;
  const r = recencyOf(lastVerified, DEMO_TODAY);
  const Icon = r.state === "recent" ? CalendarCheck : CalendarClock;
  const label = locale === "fr"
    ? r.state === "recent" ? "Contrôlé récemment" : r.state === "stale" ? "Contrôle ancien" : "Date de contrôle inconnue"
    : locale === "es"
      ? r.state === "recent" ? "Comprobado recientemente" : r.state === "stale" ? "Comprobación antigua" : "Fecha de comprobación desconocida"
      : locale === "pt"
        ? r.state === "recent" ? "Conferido recentemente" : r.state === "stale" ? "Verificação antiga" : "Data de verificação desconhecida"
        : r.label;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-[560] ${r.state === "recent" ? "text-accent-soft-ink" : "text-ink-3"} ${className ?? ""}`}>
      <Icon aria-hidden className="size-[15px]" strokeWidth={2} />
      {label}
    </span>
  );
}
