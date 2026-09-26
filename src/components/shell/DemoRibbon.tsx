import Link from "next/link";
import { DEMO_MODE } from "@/lib/config";

/** Slim in-flow strip while accounts are device-only (before the Supabase backend). Never overlaps content. */
export function DemoRibbon() {
  if (!DEMO_MODE) return null;
  return (
    <div role="note" className="relative z-[60] bg-gold-soft pt-safe text-gold">
      <p className="mx-auto flex h-7 max-w-[var(--pv-content-max)] items-center justify-center gap-2 px-4 text-[12px] whitespace-nowrap font-semibold tracking-[0.01em]">
        <span>
          Preview<span className="max-sm:hidden">: listings are real; your account is saved on this device only for now</span>
        </span>
        <Link href="/demo" className="underline underline-offset-2 hover:no-underline">
          Demo tools
        </Link>
      </p>
    </div>
  );
}
