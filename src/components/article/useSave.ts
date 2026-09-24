"use client";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/Toast";
import { cacheForOffline, uncacheForOffline } from "@/lib/offlineCache";
import { actions, useHydrated, useStore, type State } from "@/lib/store";

const selSaved = (s: State) => s.saved;
const selUser = (s: State) => s.user;

/** Save / unsave an opportunity. Saving also asks the service worker to keep both article URLs for offline reading. */
export function useSave(slug: string) {
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const saved = useStore(selSaved).includes(slug);
  const signedIn = hydrated && Boolean(user);
  const urls = [`/app/s/${slug}`, `/s/${slug}`];

  const toggle = () => {
    if (!signedIn) {
      router.push(`/signup?next=${encodeURIComponent(`/app/s/${slug}`)}`);
      return;
    }
    actions.toggleSaved(slug);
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

export async function shareLink(title: string, path: string) {
  const url = `${window.location.origin}${path}`;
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
