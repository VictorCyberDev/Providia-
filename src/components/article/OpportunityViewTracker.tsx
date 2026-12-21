"use client";

import { useEffect, useRef } from "react";
import { track } from "@/lib/analytics";

/** One explicit event for the canonical opportunity detail view, separate from general page views. */
export function OpportunityViewTracker({ slug }: { slug: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    track("opportunity_view", { programme: slug });
  }, [slug]);
  return null;
}
