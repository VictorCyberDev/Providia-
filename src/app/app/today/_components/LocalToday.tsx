"use client";

import { useEffect, useState } from "react";
import type { PersonalEdition } from "@/domain/today/personal";
import { contextFromState } from "@/lib/today/context";
import { useHydrated, useStore } from "@/lib/store";
import { PersonalView } from "./PersonalView";

/**
 * Today for a person without an account (their data lives only in this browser). Only the allowlisted context (country, level, saved
 * and tracked listing ids and, when "Personalise matches" is on, fields and goals) is sent to the server to compile the page. It is
 * not stored or logged there, and nothing else from the profile leaves the device.
 */
export function LocalToday() {
  const hydrated = useHydrated();
  const saved = useStore((s) => s.saved);
  const apps = useStore((s) => s.applications);
  const profile = useStore((s) => s.profile);
  const consents = useStore((s) => s.consents);
  const [edition, setEdition] = useState<PersonalEdition | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!hydrated) return;
    const ctx = contextFromState({ saved, applications: apps, profile, consents });
    const ctl = new AbortController();
    fetch("/api/today/personal", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ctx), signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("bad status"))))
      .then((j: { edition: PersonalEdition }) => setEdition(j.edition))
      .catch((e: unknown) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(true);
      });
    return () => ctl.abort();
  }, [hydrated, saved, apps, profile, consents]);

  if (failed) return <p className="rounded-lg bg-surface p-4 text-[15px] text-ink-2 shadow-1">Today could not be loaded. Nothing is wrong with your data; try again in a moment.</p>;
  if (!edition) return <p aria-live="polite" className="text-[15px] text-ink-3">Loading your Today...</p>;
  return <PersonalView edition={edition} />;
}
