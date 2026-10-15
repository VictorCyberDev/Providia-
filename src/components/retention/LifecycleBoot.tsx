"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { OPPORTUNITIES } from "@/data/opportunities";
import { track } from "@/lib/analytics";
import { getState, setState, useHydrated, useStore, type State } from "@/lib/store";
import { compileDeadlineLifecycleNotices, lifecycleStoreNotice, planNewLifecycleNotices } from "@/lib/retention/runtime";

const selUser = (s: State) => s.user;
const selOnboarded = (s: State) => s.profile.onboarded;
const selSaved = (s: State) => s.saved;
const selApplications = (s: State) => s.applications;
const selRoutines = (s: State) => s.routines;

function localToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Runs the bounded M10 in-app lifecycle loop without adding a second notification store. */
export function LifecycleBoot() {
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const onboarded = useStore(selOnboarded);
  const saved = useStore(selSaved);
  const applications = useStore(selApplications);
  const routines = useStore(selRoutines);
  const path = usePathname();

  useEffect(() => {
    if (!hydrated || !user || !onboarded) return;
    const current = getState();
    const drafts = compileDeadlineLifecycleNotices(OPPORTUNITIES, { saved, applications, routines }, localToday());
    const planned = planNewLifecycleNotices(drafts, current.notices, 3);
    if (planned.length === 0) return;

    const incoming = planned.map(lifecycleStoreNotice);
    setState((state) => ({ ...state, notices: [...incoming, ...state.notices].slice(0, 40) }));
    for (const _notice of planned) track("lifecycle_notice_created");
  }, [hydrated, user, onboarded, saved, applications, routines]);

  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("pv_return") !== "lifecycle") return;
    track("lifecycle_return");
    url.searchParams.delete("pv_return");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [hydrated, path]);

  return null;
}
