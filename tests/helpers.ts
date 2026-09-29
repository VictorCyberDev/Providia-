import type { Page } from "@playwright/test";
import { defaultState, type State } from "../src/lib/store";
import { chideraState } from "./fixtures/chidera";

type Seed = "chidera" | "chidera-plus" | "signedout";

/**
 * Seed the app's local state for a test (the sample persona lives only in tests/fixtures).
 * The state is written once per tab before the app loads, then the test navigates as normal.
 * The cookie choice is pre-decided ("reject all") unless consent === "none".
 */
export async function seed(page: Page, which: Seed = "signedout", opts: { theme?: "light" | "dark"; consent?: "none" } = {}) {
  const keep: Pick<State, "settings" | "cookieConsent" | "admin"> = {
    settings: { ...defaultState.settings, ...(opts.theme ? { theme: opts.theme } : {}) },
    cookieConsent:
      opts.consent === "none"
        ? null
        : { version: "v1.1", decidedAt: Date.now(), region: "default", variant: "banner", analytics: false, personalisation: false, advertising: false, marketing: false, objections: [] },
    admin: defaultState.admin,
  };
  let state: State;
  if (which === "signedout") state = { ...defaultState, ...keep, seenColdOpen: true };
  else {
    const base = chideraState(keep);
    state = which === "chidera-plus" ? { ...base, plan: { ...base.plan, tier: "plus", renewsAt: Date.now() + 30 * 86_400_000 } } : base;
  }
  await page.addInitScript((json: string) => {
    if (window.sessionStorage.getItem("pv:test-seeded")) return;
    window.localStorage.clear();
    window.localStorage.setItem("pv:state:v2", json);
    window.sessionStorage.setItem("pv:test-seeded", "1");
  }, JSON.stringify(state));
  await page.goto("/privacy");
}

/** Read the app store straight from localStorage. */
export async function readStore<T = Record<string, unknown>>(page: Page): Promise<T> {
  return page.evaluate(() => JSON.parse(window.localStorage.getItem("pv:state:v2") || "{}"));
}
