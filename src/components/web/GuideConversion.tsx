"use client";

import Link from "next/link";
import { track } from "@/lib/analytics";

type Placement = "intro" | "mid" | "end";

export function GuideConversion({ slug, placement, label }: { slug: string; placement: Placement; label?: string }) {
  // Signup attribution stores campaign but not utm_content, so embed the guide slug into the campaign for per-guide registration measurement.
  const href = `/signup?utm_source=seo&utm_medium=guide&utm_campaign=${encodeURIComponent(`scholarships-2027-${slug}`)}&utm_content=${encodeURIComponent(slug)}`;
  return (
    <aside aria-label="Personalize your scholarship search" className="rounded-xl border border-line bg-surface p-5 shadow-1 sm:p-6">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-accent-soft-ink">Your next step on Providia</p>
      <h2 className="mt-2 text-[21px] font-[720] leading-[27px] text-ink">Turn this research into your own shortlist</h2>
      <p className="mt-2 text-[15px] leading-[23px] text-ink-2">
        Create a free account to compare opportunities against your profile, save the ones worth pursuing, and keep track of application readiness. No promise of an award; just a clearer plan.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link
          href={href}
          onClick={() => track("seo_guide_signup_click", { guide_slug: slug, placement })}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-5 text-[15px] font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {label || "Create my free shortlist"}
        </Link>
        <Link href="/scholarships" className="text-[14px] font-semibold text-accent-soft-ink underline-offset-4 hover:underline" onClick={() => track("seo_guide_browse_click", { guide_slug: slug, placement })}>Browse without signing up</Link>
      </div>
    </aside>
  );
}
