"use client";
import { trackProduct } from "@/lib/product-events";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { beacon } from "@/lib/pricing/beacon";
import { useHydrated, useStore, type State } from "@/lib/store";

const selTier = (s: State) => s.plan.tier;
const selUser = (s: State) => s.user;

function track(surface: string, event: "upgrade_impression" | "upgrade_clicked", context?: string) {
  beacon("/api/plus/event", { surface, event, context });
}

/**
 * A contextual Plus offer, shown only to a signed-in Free user right after they have seen the value it refers to. One sentence of what Plus
 * adds there, no countdowns and no scarcity. Impression once per session per surface; click is counted before navigating.
 */
export function UpgradeNudge({ surface, title, body, context }: { surface: string; title: string; body: string; context?: string }) {
  const hydrated = useHydrated();
  const tier = useStore(selTier);
  const user = useStore(selUser);
  const shown = useRef(false);
  const visible = hydrated && Boolean(user) && tier !== "plus";
  useEffect(() => {
    if (!visible || shown.current) return;
    shown.current = true;
    try {
      if (sessionStorage.getItem(`pv_nudge_${surface}`)) return;
      sessionStorage.setItem(`pv_nudge_${surface}`, "1");
    } catch {
      /* storage blocked: count it once per mount */
    }
    track(surface, "upgrade_impression", context);
    trackProduct("upgrade_viewed", { source: surface.slice(0, 30) });
  }, [visible, surface, context]);
  if (!visible) return null;
  return (
    <aside aria-label="Providia Plus" className="flex flex-col gap-1.5 rounded-lg bg-accent-soft p-4">
      <p className="text-[15px] font-semibold text-accent-soft-ink">{title}</p>
      <p className="text-[14px] leading-5 text-ink-2">{body}</p>
      <Link href={`/app/plan?from=${encodeURIComponent(surface)}`} onClick={() => track(surface, "upgrade_clicked", context)} className="mt-1 w-fit text-[14px] font-semibold text-accent-soft-ink underline underline-offset-2">
        See what Plus adds
      </Link>
    </aside>
  );
}
