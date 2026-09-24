import { cn } from "@/lib/cn";

/**
 * Thin progress bar. The fill grows from zero on mount (CSS @starting-style) with a strong
 * ease-out, and retargets smoothly when the value changes (transform only, GPU-composited).
 */
export function FillBar({ value, label, className, tone = "accent" }: { value: number; label: string; className?: string; tone?: "accent" | "warning" }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-surface-3", className)}
    >
      <div className={cn("pv-fill h-full w-full", tone === "accent" ? "bg-accent" : "bg-warning")} style={{ transform: `scaleX(${v})` }} />
    </div>
  );
}
