"use client";
import { cn } from "@/lib/cn";
import { useHydrated, useStore, type State } from "@/lib/store";

const selPlus = (s: State) => s.plan.tier === "plus";
const ADS_ON = process.env.NEXT_PUBLIC_ADS_ENABLED === "1";

/**
 * Labelled ad slot (SiteStructure "Ad rules"). Off until an ad network is connected
 * (NEXT_PUBLIC_ADS_ENABLED=1); then it reserves the height so the ad causes no layout shift.
 *
 * Rules for callers: public article / hub / category pages only; never in /app,
 * sign-up, consent flows or forms; never next to Warning listings or scam content;
 * none above the H1. Sizes: hubs 90, mobile in-article 250, desktop in-article 280,
 * desktop sidebar 600.
 *
 * Never rendered for Plus members (they read ad-free).
 */
export function AdSlot({ height, label = "Advertisement", className }: { height: number; label?: string; className?: string }) {
  const hydrated = useHydrated();
  const plus = useStore(selPlus);
  // No ad network is connected yet, so nothing (not even an empty box) is shown until ads are switched on.
  if (!ADS_ON || (hydrated && plus)) return null;
  return (
    <aside
      aria-label={label}
      className={cn("flex w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line-strong bg-surface-2 text-center", className)}
      style={{ height, minHeight: height }}
      data-ad-slot={height}
    >
      <span className="text-[11px] font-semibold uppercase leading-[14px] tracking-[0.08em] text-ink-3">{label}</span>
      <span className="text-[12px] leading-4 text-ink-3">Reserved {height}px — no layout shift</span>
    </aside>
  );
}
