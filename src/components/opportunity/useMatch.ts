"use client";
import { useMemo } from "react";
import { DEMO_TODAY, type CardOpportunity } from "@/data";
import { assessMatch, intelProfileOf, type MatchV2 } from "@/lib/intel";
import { useStore, type State } from "@/lib/store";

const selProfile = (s: State) => s.profile;
const selPersonalise = (s: State) => s.consents.personalise.on;

/** Providia intelligence for the signed-in profile, respecting the personalization consent boundary. */
export function useMatch(o: CardOpportunity): MatchV2 {
  const p = useStore(selProfile);
  const personalise = useStore(selPersonalise);
  return useMemo(() => assessMatch(o, intelProfileOf(p, personalise), DEMO_TODAY), [o, p, personalise]);
}
