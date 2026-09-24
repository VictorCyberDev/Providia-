"use client";
import { useSyncExternalStore } from "react";
import { TCF_COUNTRIES } from "@/components/web/countries";
import { useViewerCountry } from "@/components/web/useViewerCountry";

function readOverride(): string | null {
  try {
    const q = new URLSearchParams(window.location.search).get("cmp");
    if (q === "tcf" || q === "default") {
      sessionStorage.setItem("pv:cmp", q);
      return q;
    }
    return sessionStorage.getItem("pv:cmp");
  } catch {
    return null;
  }
}

const noop = () => () => {};

/**
 * Which first-layer banner to show: the IAB TCF variant for EEA/UK/CH, the plain
 * one elsewhere. Country from the profile or the pv_country cookie (never the IP).
 * Demo helper: `?cmp=tcf` or `?cmp=default` forces a variant for this tab.
 */
export function useConsentRegion(): "tcf" | "default" {
  const { country } = useViewerCountry();
  const override = useSyncExternalStore(noop, readOverride, () => null);
  if (override === "tcf" || override === "default") return override;
  return country && TCF_COUNTRIES.has(country) ? "tcf" : "default";
}
