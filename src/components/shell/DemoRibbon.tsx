import { DEMO_MODE } from "@/lib/config";

/** Small persistent marker that this is a demo with fictional data. */
export function DemoRibbon() {
  if (!DEMO_MODE) return null;
  return (
    <div
      className="pointer-events-none fixed left-1/2 top-[calc(env(safe-area-inset-top)+2px)] z-[100] -translate-x-1/2 rounded-full bg-gold-soft px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.02em] text-gold shadow-1 backdrop-blur lg:left-auto lg:right-20 lg:top-auto lg:bottom-4 lg:translate-x-0"
      aria-label="Demo build with sample data. All scholarships, articles and numbers are fictional."
      role="note"
    >
      Demo build · sample data
    </div>
  );
}
