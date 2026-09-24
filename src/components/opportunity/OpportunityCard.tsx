"use client";
import Link from "next/link";
import { motion } from "framer-motion";
import { Badge, SampleTag } from "@/components/ui/Badge";
import { countryName, regionFor, type Opportunity } from "@/data";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { useCalmMotion } from "@/lib/motion";
import { useStore, type State } from "@/lib/store";
import { DeadlineChip } from "./DeadlineChip";
import { TrustBadge } from "./TrustBadge";
import { useMatch } from "./useMatch";

const selSaved = (s: State) => s.saved;
const selCountry = (s: State) => s.profile.country;

/**
 * Opportunity card (Design System v1.0): headline, 2 lines, deadline, match, trust — nothing else.
 * `layoutId`s pair with the article header for the card → article shared-element transition.
 */
export function OpportunityCard({
  o,
  href,
  showMatch = true,
  compact,
  className,
}: {
  o: Opportunity;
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

  return (
    <Link
      href={href}
      onClick={() => haptic("tap")}
      className={cn(
        "group relative flex flex-col gap-2.5 rounded-lg bg-surface p-[18px] text-left text-ink shadow-1 transition-[transform,box-shadow] duration-100 active:scale-[0.985] hover:shadow-2",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <TrustBadge trust={o.trust} />
        {o.badges.includes("new") && <Badge tone="accent">New</Badge>}
        {o.badges.includes("updated") && <Badge tone="info">Updated</Badge>}
        {saved && <Badge tone="neutral">Saved</Badge>}
        <span className="flex-1" />
        {showMatch && (
          <span className={cn("tabular text-[13px] font-[650]", o.trust === "warning" ? "text-ink-3" : "text-accent-soft-ink")}>{match.score}% match</span>
        )}
      </div>
      <motion.h3 layoutId={calm ? undefined : `opp-title-${o.slug}`} className="text-[18px] font-[650] leading-[23px] tracking-[-0.015em]">
        {o.title}
      </motion.h3>
      {!compact && <p className="line-clamp-2 text-[15px] leading-[21px] text-ink-3">{o.summary}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <motion.span layoutId={calm ? undefined : `opp-deadline-${o.slug}`}>
          <DeadlineChip deadline={o.deadline} />
        </motion.span>
        <Badge tone="outline">{place}</Badge>
        {o.sponsored && <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-warning">Sponsored</span>}
        <span className="flex-1" />
        <SampleTag />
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
