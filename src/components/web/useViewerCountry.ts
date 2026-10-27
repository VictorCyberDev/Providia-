"use client";
import { useStore, type State } from "@/lib/store";

const selCountry = (s: State) => s.profile.country;

/**
 * Explicit study/profile country only. Anonymous users are Worldwide.
 * `detected` is retained for call-site compatibility; it means explicit context exists,
 * not that Providia inferred a country from IP, timezone, name or device locale.
 */
export function useViewerCountry(): { country: string | null; detected: boolean } {
  const profileCountry = useStore(selCountry);
  const country = profileCountry || null;
  return { country, detected: Boolean(country) };
}
