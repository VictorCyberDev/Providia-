"use client";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/Toast";
import { getOpportunity } from "@/data";
import { programmeCanonicalPath } from "@/lib/search";
import { actions, getState, useHydrated, useStore, type State } from "@/lib/store";
import { completeScholarshipIntent } from "./scholarshipSaveClient";

const selSaved = (s: State) => s.saved;
const selUser = (s: State) => s.user;

/** Save / unsave an opportunity without assuming offline access or cloud sync. */
export function useSave(slug: string) {
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const saved = useStore(selSaved).includes(slug);
  const signedIn = hydrated && Boolean(user);

  const toggle = () => {
    if (!signedIn) {
      router.push(`/signup?next=${encodeURIComponent(`/app/s/${slug}`)}`);
      return;
    }
    actions.toggleSaved(slug);
    if (saved) {
      toast("Removed from saved", { tone: "info", action: { label: "Undo", onClick: () => actions.toggleSaved(slug) } });
    } else {
      if (getState().saved.includes(slug)) completeScholarshipIntent(slug);
      if (getState().saved.includes(slug)) toast("Added to your saved opportunities.");
    }
  };
  return { saved: signedIn && saved, toggle, signedIn };
}

/** Legacy public cycle links are normalized before sharing so aliases do not keep spreading externally. */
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
