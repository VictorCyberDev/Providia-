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
