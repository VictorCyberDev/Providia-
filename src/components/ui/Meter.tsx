"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * A progress meter that explains a change. With `from` (the value the learner last saw) it starts there and eases to `value`, so a rise in
 * readiness or progress is visible as movement rather than a silent swap. Without `from` it fills from empty once. Transform only; under
 * reduced motion the global rule collapses the transition so it simply shows the value. The number is always written next to it by the caller.
 */
export function Meter({ value, from, label, tone = "accent", className }: { value: number; from?: number | null; label: string; tone?: "accent" | "warning"; className?: string }) {
  const v = Math.max(0, Math.min(1, value));
  const start = from === null || from === undefined ? 0 : Math.max(0, Math.min(1, from));
  const [shown, setShown] = useState(start);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(v));
    return () => cancelAnimationFrame(id);
  }, [v]);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} className={cn("h-1.5 w-full overflow-hidden rounded-full bg-surface-3", className)}>
      <div className={cn("pv-meter-fill h-full w-full", tone === "accent" ? "bg-accent" : "bg-warning")} style={{ transform: `scaleX(${shown})` }} />
    </div>
  );
}
