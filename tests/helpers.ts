import type { Page } from "@playwright/test";

/**
 * Seed demo state through /demo (the same entry point scripts/shot.mjs uses).
 *   seed: "chidera" (signed-in sample persona) | "signedout"
 * The cookie choice is pre-decided ("reject all") unless consent === "none".
 */
export async function seed(page: Page, seed: "chidera" | "signedout" = "signedout", opts: { theme?: "light" | "dark"; consent?: "none" } = {}) {
  const q = new URLSearchParams({ seed });
  if (opts.theme) q.set("theme", opts.theme);
  if (opts.consent) q.set("consent", opts.consent);
  await page.goto(`/demo?${q.toString()}`);
  await page.waitForSelector("[data-ready]", { timeout: 20_000 });
}

/** Read the demo store straight from localStorage. */
export async function readStore<T = Record<string, unknown>>(page: Page): Promise<T> {
  return page.evaluate(() => JSON.parse(window.localStorage.getItem("pv:state:v2") || "{}"));
}
