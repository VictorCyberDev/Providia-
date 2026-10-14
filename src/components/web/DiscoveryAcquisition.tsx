"use client";

import { useEffect, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { send, track } from "@/lib/analytics";

const CAMPAIGN = "discovery";
const ATTRIBUTION_KEY = "pv:m6:discovery-share-landing:v1";
const DISCOVERY_PARAMS = ["q", "nationality", "study", "level", "field", "funding", "kind"] as const;

function attributedUrl() {
  const current = new URL(window.location.href);
  const url = new URL("/scholarships", window.location.origin);
  for (const key of DISCOVERY_PARAMS) {
    const value = current.searchParams.get(key);
    if (value) url.searchParams.set(key, value);
  }
  url.searchParams.set("utm_source", "share");
  url.searchParams.set("utm_medium", "organic");
  url.searchParams.set("utm_campaign", CAMPAIGN);
  return url.toString();
}

/**
 * Provider-independent M6 acquisition loop.
 *
 * Sharing keeps the supported discovery state, adds first-party attribution, and never changes ranking.
 * Unknown query parameters are deliberately not propagated into shared links. A share landing is recorded
 * once per browser session through the existing privacy-light analytics pipe.
 */
export function DiscoveryAcquisition() {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("utm_campaign") !== CAMPAIGN || params.get("utm_source") !== "share") return;
    try {
      if (window.sessionStorage.getItem(ATTRIBUTION_KEY)) return;
      window.sessionStorage.setItem(ATTRIBUTION_KEY, "1");
    } catch {
      // Attribution must never block discovery when storage is unavailable.
    }
    send("event", {
      n: "discovery_share_landing",
      u: {
        s: "share",
        m: params.get("utm_medium") ?? "organic",
        c: CAMPAIGN,
      },
    });
  }, []);

  async function share() {
    const url = attributedUrl();
    const payload = {
      title: "Providia funding search",
      text: "Explore scholarships, fellowships, grants and other funding opportunities on Providia.",
      url,
    };

    if (typeof navigator.share === "function") {
      try {
        await navigator.share(payload);
        track("discovery_share");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      track("discovery_share_copy");
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard permissions vary. A failed share should not affect the page.
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-line bg-surface px-4 text-[14px] font-semibold text-ink-2 shadow-[0_1px_2px_rgb(13_19_16/0.04)] transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      aria-live="polite"
    >
      {copied ? <Check aria-hidden className="size-4" /> : <Share2 aria-hidden className="size-4" />}
      {copied ? "Link copied" : "Share this search"}
    </button>
  );
}
