"use client";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/Toast";
import { getOpportunity } from "@/data";
import { cacheForOffline, uncacheForOffline } from "@/lib/offlineCache";
import { programmeCanonicalPath } from "@/lib/search";
import { kindOfOpportunity } from "@/lib/search/taxonomy";
import { actions, useHydrated, useStore, type State } from "@/lib/store";
import { track } from "@/lib/analytics";

const selSaved = (s: State) => s.saved;
const selUser = (s: State) => s.user;

/** Save / unsave an opportunity, retaining its canonical public page for offline reading. */
export function useSave(slug: string, canonicalUrl?: string, opportunityKind?: string) {
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const saved = useStore(selSaved).includes(slug);
  const signedIn = hydrated && Boolean(user);
  const opportunity = getOpportunity(slug);
  const kind = opportunityKind ?? (opportunity ? kindOfOpportunity(opportunity) : "scholarship");
  const isScholarship = ["scholarship", "bursary", "award"].includes(kind);
  const publicUrl = canonicalUrl || (opportunity && opportunity.trust !== "warning" ? programmeCanonicalPath(opportunity) : `/s/${slug}`);
  const urls = [`/app/s/${slug}`, publicUrl];

  const toggle = () => {
    if (!signedIn) {
      track("save_intent", { programme: slug });
      router.push(`/signup?programme=${encodeURIComponent(slug)}&next=${encodeURIComponent(`/app/s/${slug}`)}`);
      return;
    }
    actions.toggleSaved(slug);
    track(isScholarship ? "save_scholarship" : "save_opportunity", { programme: slug, saved: !saved, ...(isScholarship ? {} : { opportunity_kind: kind }) });
    if (saved) {
      uncacheForOffline(urls);
      toast("Removed from saved", { tone: "info", action: { label: "Undo", onClick: () => actions.toggleSaved(slug) } });
    } else {
      cacheForOffline(urls);
      toast("Saved. You can read it offline too.");
    }
  };
  return { saved: signedIn && saved, toggle, signedIn };
}

/** Share the canonical public URL rather than a legacy or internal application route. */
export async function shareLink(title: string, path: string) {
  const legacy = path.match(/^\/s\/([^/?#]+)$/);
  const opportunity = legacy ? getOpportunity(decodeURIComponent(legacy[1]!)) : undefined;
  const canonicalPath = opportunity && opportunity.trust !== "warning" ? programmeCanonicalPath(opportunity) : path;
  const url = `${window.location.origin}${canonicalPath}`;
  try {
    if (navigator.share) {
      await navigator.share({ title, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  } catch (e) {
    if ((e as Error)?.name !== "AbortError") toast("Couldn’t share. Copy the address from your browser instead.", { tone: "info" });
  }
}
