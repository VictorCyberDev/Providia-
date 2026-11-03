"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/Toast";
import { getOpportunity } from "@/data";
import { completeIntent, readPendingIntent } from "@/lib/pending-intent";
import { actions, getState, useHydrated, useStore, type State } from "@/lib/store";

const selUser = (s: State) => s.user;

/**
 * Finishes a Save/Start the person tapped while signed out, as soon as they are signed in inside the app, then returns them to
 * the opportunity and confirms it. Runs once per intent.
 */
export function PendingIntentRunner() {
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const ran = useRef(false);
  useEffect(() => {
    if (!hydrated || !user || ran.current) return;
    const intent = readPendingIntent();
    if (!intent) return;
    ran.current = true;
    const r = completeIntent(intent, {
      isSaved: (id) => getState().saved.includes(id),
      exists: (id) => Boolean(getOpportunity(id)),
      save: (id) => actions.toggleSaved(id),
      start: (id) => actions.startApplication(id),
    });
    if (r.started) toast("Application started. Here is what you need.");
    else if (r.saved) toast("Saved. We'll keep track of the deadline and important changes.");
    router.replace(r.href);
  }, [hydrated, user, router]);
  return null;
}
