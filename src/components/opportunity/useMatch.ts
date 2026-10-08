"use client";
import { useMemo } from "react";
import type { Opportunity } from "@/data";
import { assessMatch, intelProfileOf, type MatchV2 } from "@/lib/intel";
import { useStore, type State } from "@/lib/store";

const selProfile = (s: State) => s.profile;
const selPersonalise = (s: State) => s.consents.personalise.on;

/**
 * Providia Match v2 (src/lib/intel/match.ts) for the signed-in profile. When "Personalise my matches" is off,
 * only the country and level typed in the profile are used (consent-state map).
 */
export function useMatch(o: Opportunity): MatchV2 {
  const p = useStore(selProfile);
  const personalise = useStore(selPersonalise);
  return useMemo(() => assessMatch(o, intelProfileOf(p, personalise)), [o, p, personalise]);
}
