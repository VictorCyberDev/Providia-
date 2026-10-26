import { cn } from "@/lib/cn";

/** "Proof acquired": a check that draws in once. Decorative (the row beside it says what was proven). No confetti, no sound. */
export function Stamp({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={cn("pv-stamp size-6 shrink-0 text-accent", className)} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" strokeWidth={1.6} opacity={0.35} />
      <path d="M7.5 12.5l3 3 6-6.5" />
    </svg>
  );
}
