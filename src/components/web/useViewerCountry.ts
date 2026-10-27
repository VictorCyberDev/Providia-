"use client";
import { studyCountryOf } from "@/domain/localization/profile";
import { useStore, type State } from "@/lib/store";

const selProfile = (s: State) => s.profile;

/**
 * Explicit study/browsing context only. Anonymous users are Worldwide.
 * This value is never citizenship, residence or an eligibility fact.
 */
export function useViewerCountry(): { country: string | null; detected: boolean } {
  const profile = useStore(selProfile);
  const country = studyCountryOf(profile) ?? null;
  return { country, detected: Boolean(country) };
}
