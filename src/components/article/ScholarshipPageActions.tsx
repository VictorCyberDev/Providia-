"use client";

import Link from "next/link";
import { ArrowRight, ExternalLink } from "lucide-react";
import { track } from "@/lib/analytics";
import { useHydrated, useStore, type State } from "@/lib/store";

const selectUser = (state: State) => state.user;

type Placement = "hero" | "checklist" | "bottom";\ntype ApplicationState = "active" | "closing-soon" | "closes-today" | "upcoming" | "expired" | "verify";

/**
 * The verified official application is never gated.
 * Providia's optional account offer is framed around readiness, not a false promise
 * that an application or scholarship is automatically saved on signup.
 */
export function ScholarshipPageActions({
  slug,
  officialUrl,
  placement,
}: {
  slug: string;
  officialUrl: string;
  placement: Placement;
}) {
  const hydrated = useHydrated();
  const user = useStore(selectUser);
  const signedIn = hydrated && Boolean(user);
  const signup = `/signup?programme=${encodeURIComponent(slug)}&utm_source=organic&utm_medium=scholarship_page&utm_campaign=readiness`;\n  const applicationOpen = applicationState === "active" || applicationState === "closing-soon" || applicationState === "closes-today";\n  const unavailableLabel = applicationState === "expired" ? "Applications closed" : applicationState === "upcoming" ? "Applications not open yet" : "Confirm application status";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={signedIn ? "/app" : signup}
          onClick={() => track(signedIn ? "scholarship_workspace_intent" : "scholarship_signup_intent", {
            programme: slug,
            placement,
          })}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-accent px-5 py-3 text-[15px] font-semibold text-white shadow-1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {signedIn ? "Open my Providia workspace" : "Prepare with a free Providia account"}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
        <a
          href={officialUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track("scholarship_official_click", { programme: slug, placement })}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-line bg-surface px-5 py-3 text-[15px] font-semibold text-ink hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {applicationOpen ? "View official application" : "Check provider for updates"}
          <ExternalLink aria-hidden="true" className="size-4" />
        </a>
      </div>
      <p className="text-[12px] leading-5 text-ink-3">
        No Providia account is needed to open the official provider page. Any fees or scholarship awards are determined by that provider, not Providia.
      </p>
    </div>
  );
}
