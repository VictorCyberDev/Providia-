"use client";
import { actions, type CookieConsent } from "@/lib/store";
import type { Choices } from "./model";

/** Single write path for the cookie layer: logged with timestamp, policy version, region and UI variant. */
export function saveCookieChoice(choices: Choices, region: "tcf" | "default", variant: CookieConsent["variant"], objections: string[] = []) {
  actions.setCookieConsent({ ...choices, region, variant, objections });
}
