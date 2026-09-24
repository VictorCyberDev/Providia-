"use client";
import { useEffect, useState } from "react";
import { useStore, type State } from "@/lib/store";
import { services } from "@/services";

const selCountry = (s: State) => s.profile.country;

/**
 * The viewer's country: profile (signed in) → pv_country cookie (services.geo) → null.
 * Callers decide the fallback (hubs default to Nigeria). Never reads the IP.
 */
export function useViewerCountry(): { country: string | null; detected: boolean } {
  const profileCountry = useStore(selCountry);
  const [geo, setGeo] = useState<string | null>(null);
  useEffect(() => {
    if (profileCountry) return;
    let alive = true;
    services.geo.country().then((r) => {
      if (alive) setGeo(r.country);
    });
    return () => {
      alive = false;
    };
  }, [profileCountry]);
  const country = profileCountry || geo;
  return { country: country || null, detected: Boolean(country) };
}
