"use client";

import Link from "next/link";
import { ArrowRight, ExternalLink, Bookmark, BookmarkCheck, Share2 } from "lucide-react";
import { track } from "@/lib/analytics";
import { useHydrated, useStore, type State } from "@/lib/store";
import { useSave, shareLink } from "./useSave";

const selectUser = (state: State) => state.user;
type Placement = "hero" | "checklist" | "bottom";

/** Official information and application links remain public; Providia's readiness tools are optional. */
export function ScholarshipPageActions({
  slug,
  officialUrl,
  applicationUrl,
  title,
  canonicalPath,
  placement,
  opportunityKind = "scholarship",
}: {
  slug: string;
  officialUrl: string;
  applicationUrl?: string;
  title?: string;
  canonicalPath?: string;
  placement: Placement;
  opportunityKind?: string;
}) {
  const hydrated = useHydrated();
  const user = useStore(selectUser);
  const signedIn = hydrated && Boolean(user);
  const destination = canonicalPath || `/opportunities/${slug}`;
  const save = useSave(slug, destination, opportunityKind);
  const nextPath = `/app/s/${slug}#why`;
  const signup = `/signup?programme=${encodeURIComponent(slug)}&next=${encodeURIComponent(nextPath)}`;
  const applicationHref = applicationUrl || officialUrl;
  const hasSeparateApplication = Boolean(applicationUrl && applicationUrl !== officialUrl);
  const isScholarship = ["scholarship", "bursary", "award"].includes(opportunityKind);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={signedIn ? nextPath : signup}
          onClick={() => {
            track("eligibility_check_intent", { programme: slug, placement });
            if (!signedIn) {
              if (isScholarship) track("scholarship_signup_intent", { programme: slug, placement });
              else track("opportunity_signup_intent", { programme: slug, placement, opportunity_kind: opportunityKind });
            }
          }}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-accent px-5 py-3 text-[15px] font-semibold text-white shadow-1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {signedIn ? "Check my eligibility" : "Check eligibility & prepare"}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
        <a
          href={applicationHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            if (isScholarship) {
              track(hasSeparateApplication ? "scholarship_apply_click" : "scholarship_official_click", { programme: slug, placement });
            } else {
              track(hasSeparateApplication ? "opportunity_apply_click" : "opportunity_official_click", { programme: slug, placement, opportunity_kind: opportunityKind });
            }
          }}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-line bg-surface px-5 py-3 text-[15px] font-semibold text-ink hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {hasSeparateApplication ? "Start official application" : "View official programme"}
          <ExternalLink aria-hidden="true" className="size-4" />
        </a>
      </div>

      {placement === "hero" && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={save.toggle} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-[13px] font-semibold text-ink-2 hover:bg-surface-2">
            {save.saved ? <BookmarkCheck aria-hidden className="size-4" /> : <Bookmark aria-hidden className="size-4" />}
            {save.saved ? "Saved" : "Save opportunity"}
          </button>
          <button type="button" onClick={() => void shareLink(title || slug, destination)} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-[13px] font-semibold text-ink-2 hover:bg-surface-2">
            <Share2 aria-hidden className="size-4" /> Share
          </button>
          {hasSeparateApplication && (
            <a href={officialUrl} target="_blank" rel="noopener noreferrer" onClick={() => isScholarship
                ? track("scholarship_official_click", { programme: slug, placement })
                : track("opportunity_official_click", { programme: slug, placement, opportunity_kind: opportunityKind })} className="inline-flex min-h-10 items-center gap-2 rounded-md px-3 py-2 text-[13px] font-semibold text-accent-soft-ink hover:bg-surface-2">
              Programme details <ExternalLink aria-hidden className="size-3.5" />
            </a>
          )}
        </div>
      )}

      <p className="text-[12px] leading-5 text-ink-3">
        You can open official information and application pages without a Providia account. Eligibility, funding, benefits and selection decisions belong to the provider, not Providia.
      </p>
    </div>
  );
}
