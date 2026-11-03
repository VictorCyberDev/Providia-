"use client";
import { setPendingIntent } from "@/lib/pending-intent";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/Toast";
import { getOpportunity } from "@/data";
import { cacheForOffline, uncacheForOffline } from "@/lib/offlineCache";
import { programmeCanonicalPath } from "@/lib/search";
import { actions, getState, useHydrated, useStore, type State } from "@/lib/store";

const selSaved = (s: State) => s.saved;
const selUser = (s: State) => s.user;

/** Save / unsave an opportunity. Saving keeps the private article and evergreen public programme URL offline. */
export function useSave(slug: string) {
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const saved = useStore(selSaved).includes(slug);
  const signedIn = hydrated && Boolean(user);
  const opportunity = getOpportunity(slug);
  const publicUrl = opportunity && opportunity.trust !== "warning" ? programmeCanonicalPath(opportunity) : `/s/${slug}`;
  const urls = [`/app/s/${slug}`, publicUrl];

  const toggle = () => {
    if (!signedIn) {
      setPendingIntent({ kind: "save", oppId: slug, next: `/app/s/${slug}` });
      router.push(`/signup?next=${encodeURIComponent(`/app/s/${slug}`)}`);
      return;
    }
    actions.toggleSaved(slug);
    if (saved) {
      uncacheForOffline(urls);
      toast("Removed from saved", { tone: "info", action: { label: "Undo", onClick: () => actions.toggleSaved(slug) } });
    } else {
      cacheForOffline(urls);
      toast("Saved. We'll keep track of the deadline in your reminders.", {
        action: getState().applications.some((a) => a.oppId === slug) ? undefined : { label: "Start application", onClick: () => router.push(`/app/applications/${actions.startApplication(slug)}`) },
        duration: 6000,
      });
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
