#!/usr/bin/env node
/**
 * Quality-loop screenshots.
 *   node scripts/shot.mjs /app /app/explore --seed chidera --out shots/home
 * Captures each route at 390×844 and 1440×900, light and dark.
 * Options:
 *   --base http://localhost:3000   server to hit
 *   --seed chidera|signedout|fresh chidera = signed-in sample persona
 *   --only mobile|desktop           limit viewports
 *   --theme light|dark              limit themes
 *   --full                          full-page screenshots
 *   --wait 600                      extra ms to wait after load
 *   --consent none                  keep the cookie banner (default: pre-decided "reject all")
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const flag = (k) => args.includes(`--${k}`);
const routes = args.filter((a, i) => a.startsWith("/") && !(args[i - 1] || "").startsWith("--"));
const base = opt("base", "http://localhost:3000");
const out = opt("out", "shots");
const seed = opt("seed", "signedout");
const only = opt("only", "");
const themeOnly = opt("theme", "");
const wait = Number(opt("wait", "700"));
mkdirSync(out, { recursive: true });

const viewports = [
  { name: "mobile", width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: "desktop", width: 1440, height: 900, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
].filter((v) => !only || v.name === only);
const themes = ["light", "dark"].filter((t) => !themeOnly || t === themeOnly);

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
for (const vp of viewports) {
  for (const theme of themes) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor, colorScheme: theme });
    const page = await ctx.newPage();
    const consent = opt("consent", "");
    await page.goto(`${base}/demo?seed=${seed}&theme=${theme}${consent ? `&consent=${consent}` : ""}`, { waitUntil: "networkidle" });
    await page.waitForSelector("[data-ready]", { timeout: 15000 }).catch(() => {});
    for (const r of routes) {
      await page.goto(base + r, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(wait);
      const file = `${out}/${r.replace(/[/?=&]+/g, "_").replace(/^_/, "") || "root"}.${vp.name}.${theme}.png`;
      await page.screenshot({ path: file, fullPage: flag("full") });
      console.log(file);
    }
    await ctx.close();
  }
}
await browser.close();
