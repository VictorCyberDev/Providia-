"use client";

import Link from "next/link";
import { ArrowRight, ExternalLink } from "lucide-react";
import { track } from "@/lib/analytics";
import { useHydrated, useStore, type State } from "@/lib/store";

const selectUser = (state: State) => state.user;

type Placement = "hero" | "checklist" | "bottom";

/**
 * The verified official application is never gated.
 * Providia's optional account offer is framed around readiness, not a false promise
 * that an application or scholarship is automatically saved on signup.
 */
export function ScholarshipPageActions({
  slug,
  officialUrl,
  placement,
  kind = "scholarship",
  closed = false,
}: {
  slug: string;
  officialUrl: string;
  placement: Placement;
  kind?: string;
  closed?: boolean;
}) {
  const hydrated = useHydrated();
  const user = useStore(selectUser);
  const signedIn = hydrated && Boolean(user);
  const signup = `/signup?programme=${encodeURIComponent(slug)}&utm_source=organic&utm_medium=opportunity_page&utm_campaign=readiness`;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        {!closed ? (
          <Link
            href={signedIn ? "/app" : signup}
            onClick={() => {
              track(signedIn ? "opportunity_workspace_intent" : "opportunity_signup_intent", { programme: slug, placement, opportunity_kind: kind });
              if (kind === "scholarship") track(signedIn ? "scholarship_workspace_intent" : "scholarship_signup_intent", { programme: slug, placement });
            }}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-accent px-5 py-3 text-[15px] font-semibold text-white shadow-1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {signedIn ? "Open my Providia workspace" : "Prepare with a free Providia account"}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        ) : null}
        <a
          href={officialUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            track(closed ? "opportunity_archive_source_click" : "opportunity_official_click", { programme: slug, placement, opportunity_kind: kind });
            if (!closed && kind === "scholarship") track("scholarship_official_click", { programme: slug, placement });
          }}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-line bg-surface px-5 py-3 text-[15px] font-semibold text-ink hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {closed ? "Check provider for a future cycle" : "View official provider page"}
          <ExternalLink aria-hidden="true" className="size-4" />
        </a>
      </div>
      <p className="text-[12px] leading-5 text-ink-3">
        {closed
          ? "This application cycle has closed. Providia retains this page as a historical reference; check the provider for any future call."
          : "No Providia account is needed to open the official provider page. Any fees, prizes, compensation or awards are determined by that provider, not Providia."}
      </p>      <p className="text-[12px] leading-5 text-ink-3">
        No Providia account is needed to open the official provider page. Any fees, prizes, compensation or awards are determined by that provider, not Providia.
      </p>
    </div>
  );
}
