import Link from "next/link";
import { DEMO_MODE } from "@/lib/config";

/** Slim in-flow strip marking the demo build. Never overlaps content. */
export function DemoRibbon() {
  if (!DEMO_MODE) return null;
  return (
    <div role="note" className="relative z-[60] bg-gold-soft pt-safe text-gold">
      <p className="mx-auto flex h-7 max-w-[var(--pv-content-max)] items-center justify-center gap-2 px-4 text-[12px] whitespace-nowrap font-semibold tracking-[0.01em]">
        <span>
          Demo build · sample data<span className="max-sm:hidden">. Every scholarship, name and number is fictional.</span>
        </span>
        <Link href="/demo" className="underline underline-offset-2 hover:no-underline">
          Demo tools
        </Link>
      </p>
    </div>
  );
}
