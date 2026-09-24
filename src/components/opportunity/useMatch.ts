"use client";
import { useMemo } from "react";
import { matchScore, type MatchResult, type Opportunity } from "@/data";
import { useStore, type State } from "@/lib/store";

const selProfile = (s: State) => s.profile;
const selPersonalise = (s: State) => s.consents.personalise.on;

/**
 * Match score for the signed-in profile. When "Personalise my matches" is off
 * we still compute eligibility from the typed profile (consent-state map:
 * "Matches use only the country and level typed in the profile").
 */
export function useMatch(o: Opportunity): MatchResult {
  const p = useStore(selProfile);
  const personalise = useStore(selPersonalise);
  return useMemo(
    () =>
      matchScore(o, {
        country: p.country,
        level: p.level,
        course: personalise ? p.course : "",
        fields: personalise ? p.fields : [],
        cgpa: personalise ? p.cgpa : null,
      }),
    [o, p, personalise],
  );
}
