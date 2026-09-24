"use client";
import { cn } from "@/lib/cn";
import { useHydrated, useStore, type State } from "@/lib/store";

const selUser = (s: State) => s.user;

/**
 * Reserved, labelled ad placeholder (SiteStructure "Ad rules"). NO ad code is ever
 * loaded in the demo build — this only reserves the height so a future slot causes
 * no layout shift (CLS 0).
 *
 * Rules for callers: public article / hub / category pages only; never in /app,
 * sign-up, consent flows or forms; never next to Warning listings or scam content;
 * none above the H1. Sizes: hubs 90, mobile in-article 250, desktop in-article 280,
 * desktop sidebar 600.
 *
 * Never rendered for signed-in users (they read ad-free).
 */
export function AdSlot({ height, label = "Advertisement", className }: { height: number; label?: string; className?: string }) {
  const hydrated = useHydrated();
  const user = useStore(selUser);
  if (hydrated && user) return null;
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
