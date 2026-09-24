import { ShieldCheck, ShieldQuestion, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { Trust } from "@/data";

/** Trust states always pair icon + label, never colour alone. Red is reserved for Warning. */
export function TrustBadge({ trust, className }: { trust: Trust; className?: string }) {
  if (trust === "verified")
    return (
      <Badge tone="accent" icon={<ShieldCheck aria-hidden />} className={className}>
        Verified by Providia
      </Badge>
    );
  if (trust === "warning")
    return (
      <Badge tone="danger" icon={<TriangleAlert aria-hidden />} className={className}>
        Warning
      </Badge>
    );
  return (
    <Badge tone="neutral" icon={<ShieldQuestion aria-hidden />} className={className}>
      Unverified
    </Badge>
  );
}

/** Quiet inline trust mark for dense lists: icon + short word, no pill. Warning keeps its red badge. */
export function TrustMark({ trust, className }: { trust: Trust; className?: string }) {
  if (trust === "warning") return <TrustBadge trust="warning" className={className} />;
  const verified = trust === "verified";
  const Icon = verified ? ShieldCheck : ShieldQuestion;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-[560] ${verified ? "text-accent-soft-ink" : "text-ink-3"} ${className ?? ""}`}>
      <Icon aria-hidden className="size-[15px]" strokeWidth={2} />
      {verified ? "Verified" : "Unverified"}
    </span>
  );
}
