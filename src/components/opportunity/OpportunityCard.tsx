"use client";
import Link from "next/link";
import { motion } from "framer-motion";
import { Bookmark } from "lucide-react";
import { countryName, regionFor, type CardOpportunity } from "@/data";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { useCalmMotion } from "@/lib/motion";
import { programmeCanonicalPath } from "@/lib/search";
import { useStore, type State } from "@/lib/store";
import { ApplicationStatusChip, DeadlineText } from "./DeadlineChip";
import { TrustMark } from "./TrustBadge";
import { useMatch } from "./useMatch";
import { fitLabel } from "@/lib/intel";
import { MoneyText } from "@/components/ui/Money";

const selSaved = (s: State) => s.saved;
const selCountry = (s: State) => s.profile.country;

/**
 * Opportunity card (Design System v1.0): headline, 2 lines, deadline, fit, trust — nothing else.
 * `layoutId`s pair with the article header for the card → article shared-element transition.
 * M5 canonical rule: public non-warning `/s/...` hrefs are normalized to evergreen programme URLs.
 */
export function OpportunityCard({
  o,
  href,
  showMatch = true,
  compact,
  className,
}: {
  o: CardOpportunity;
  href: string;
  showMatch?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const saved = useStore(selSaved).includes(o.id);
  const viewer = useStore(selCountry);
  const match = useMatch(o);
  const calm = useCalmMotion();
  const region = regionFor(o, viewer);
  const place = o.country === "XX" ? "Unknown" : region === "africa" && o.country !== viewer ? "Africa" : countryName(o.country);
  const resolvedHref = href.startsWith("/s/") && o.trust !== "warning" ? programmeCanonicalPath(o) : href;

  const fresh = o.badges.includes("updated") ? "Updated" : o.badges.includes("new") ? "New" : null;

  return (
    <Link
      href={resolvedHref}
      onClick={() => haptic("tap")}
      className={cn(
        "pv-lift pv-press group relative flex flex-col gap-2 rounded-lg bg-surface p-5 text-left text-ink shadow-1",
        className,
      )}
    >
      <div className="flex items-center gap-2.5">
        <TrustMark trust={o.trust} lastVerified={o.lastVerified} />\n        <ApplicationStatusChip opportunity={o} />
        {fresh && <span className="text-[13px] font-[560] text-info">{fresh}</span>}
        <span className="flex-1" />
        {saved && <Bookmark aria-label="Saved" className="size-4 fill-current text-accent-soft-ink" strokeWidth={2} />}
        {showMatch && o.trust !== "warning" && (
          <span className={cn("text-[13px] font-[650]", match.fit.band === "unknown" || match.eligibility.state === "not-eligible" ? "text-ink-3" : "text-accent-soft-ink")}>{fitLabel(match)}</span>
        )}
      </div>
      <motion.h3 layoutId={calm ? undefined : `opp-title-${o.slug}`} className="text-[17px] font-[650] leading-[22px] tracking-[-0.015em]">
        {o.title}
      </motion.h3>
      {!compact && (
        <p className="line-clamp-2 text-[15px] leading-[21px] text-ink-3">
          <MoneyText text={o.summary} />
        </p>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-3">
        <motion.span layoutId={calm ? undefined : `opp-deadline-${o.slug}`}>
          <DeadlineText deadline={o.deadline} />
        </motion.span>
        <span>{place}</span>
        {o.sponsored && <span className="font-semibold text-warning">Sponsored</span>}
      </div>
    </Link>
  );
}

export function OpportunityCardSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-2.5 rounded-lg bg-surface p-[18px] shadow-1">
      <div className="flex gap-2">
        <div className="skeleton h-6 w-36 rounded-full" />
        <div className="skeleton ml-auto h-6 w-20 rounded-full" />
      </div>
      <div className="skeleton h-5 w-4/5" />
      <div className="skeleton h-4 w-full" />
      <div className="skeleton h-4 w-2/3" />
      <div className="flex gap-2">
        <div className="skeleton h-6 w-24 rounded-full" />
        <div className="skeleton h-6 w-16 rounded-full" />
      </div>
    </div>
  );
}
