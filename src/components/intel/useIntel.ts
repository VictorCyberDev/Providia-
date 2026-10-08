"use client";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { DEMO_TODAY, getOpportunities, type Opportunity } from "@/data";
import { haptic } from "@/lib/haptics";
import { assessOpportunity, intelProfileOf, opportunityRadar, type ActionLink, type OpportunityIntel } from "@/lib/intel";
import { actions, useStore, type State } from "@/lib/store";

const selProfile = (s: State) => s.profile;
const selPersonalise = (s: State) => s.consents.personalise.on;
const selVault = (s: State) => s.vault;
const selLetters = (s: State) => s.letters;
const selCv = (s: State) => s.cv;
const selApps = (s: State) => s.applications;
const selHidden = (s: State) => s.hidden;

/** The intelligence slice (src/lib/intel/radar.ts) for one opportunity, from this device's profile and documents. */
export function useOpportunityIntel(o: Opportunity): OpportunityIntel {
  const profile = useStore(selProfile);
  const personalise = useStore(selPersonalise);
  const vault = useStore(selVault);
  const letters = useStore(selLetters);
  const cv = useStore(selCv);
  const apps = useStore(selApps);
  return useMemo(
    () => assessOpportunity(o, intelProfileOf(profile, personalise), { vault, letters, cv }, apps.find((a) => a.oppId === o.id) ?? null, DEMO_TODAY),
    [o, profile, personalise, vault, letters, cv, apps],
  );
}

/** Your Opportunity Radar: the ranked slices for every open opportunity you could apply for. */
export function useRadar(): OpportunityIntel[] {
  const profile = useStore(selProfile);
  const personalise = useStore(selPersonalise);
  const vault = useStore(selVault);
  const letters = useStore(selLetters);
  const cv = useStore(selCv);
  const applications = useStore(selApps);
  const hidden = useStore(selHidden);
  return useMemo(
    () => opportunityRadar({ opportunities: getOpportunities(), profile: intelProfileOf(profile, personalise), assets: { vault, letters, cv }, applications, hidden, today: DEMO_TODAY }),
    [profile, personalise, vault, letters, cv, applications, hidden],
  );
}

/** Runs an action link: opens the tool, starting the application first when the tool needs one. */
export function useRunAction() {
  const router = useRouter();
  return (a: ActionLink, o: Opportunity) => {
    haptic("tap");
    if (a.external) {
      window.open(a.href, "_blank", "noopener,noreferrer");
      return;
    }
    if (a.startApplication) {
      const id = actions.startApplication(o.id);
      router.push(a.kind === "draft-statement" ? `/app/applications/${id}/statement` : `/app/applications/${id}`);
      return;
    }
    router.push(a.href);
  };
}
