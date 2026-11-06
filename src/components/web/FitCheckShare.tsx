"use client";
import { useEffect, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { track } from "@/lib/analytics";

/** Only public, non-identifying search facets enter a shared URL. */
export function FitCheckShare({ query, count, completed }: {
  query: { nationality: string; level: string; field: string; study: string };
  count: number;
  completed: boolean;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (completed) track("fit_check_completed", { count: Math.min(1000, Math.max(0, count)) });
  }, [completed, count]);

  async function share() {
    const url = new URL("/fit-check", window.location.origin);
    for (const key of ["nationality", "level", "field", "study"] as const) if (query[key]) url.searchParams.set(key, query[key]);
    url.searchParams.set("utm_source", "share");
    url.searchParams.set("utm_medium", "referral");
    url.searchParams.set("utm_campaign", "fit_check");

    if (navigator.share) {
      try {
        await navigator.share({ title: "Providia Scholarship Fit Check", text: "Find scholarships worth reviewing in one minute.", url: url.toString() });
        track("fit_check_shared");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      track("fit_check_share_copy");
    } catch {
      window.prompt("Copy this scholarship shortlist link", url.toString());
    }
  }

  return (
    <button type="button" onClick={share} aria-live="polite" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 text-[14px] font-semibold hover:bg-surface-2">
      {copied ? <Check className="size-4" aria-hidden /> : <Share2 className="size-4" aria-hidden />}
      {copied ? "Link copied" : "Share this shortlist"}
    </button>
  );
}
