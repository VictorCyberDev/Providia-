import { defineConfig, devices } from "@playwright/test";
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Providia E2E harness.
 *   PW_BASE_URL   server to test (default http://localhost:3000, e.g. the dev server)
 *   PW_PROD=1     set when PW_BASE_URL is a production build (`next start`) — enables SW tests
 *   PW_CHROMIUM   explicit Chromium binary (optional)
 *
 * We never run `playwright install` here: if the browser pinned by @playwright/test
 * isn't present, fall back to whichever Chromium is installed under
 * PLAYWRIGHT_BROWSERS_PATH (e.g. /opt/pw-browsers/chromium-1194).
 */
function chromiumPath(): string | undefined {
  if (process.env.PW_CHROMIUM) return process.env.PW_CHROMIUM;
  try {
    if (existsSync(chromium.executablePath())) return undefined; // pinned build is installed
  } catch {
    /* fall through */
  }
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || "/opt/pw-browsers";
  try {
    const dirs = readdirSync(root)
      .filter((d) => /^chromium-\d+$/.test(d))
      .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
    for (const d of dirs) {
      for (const bin of ["chrome-linux/chrome", "chrome-linux64/chrome", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"]) {
        const p = join(root, d, bin);
        if (existsSync(p)) return p;
      }
    }
  } catch {
    /* no local browsers */
  }
  return undefined;
}

const executablePath = chromiumPath();
const launchOptions = executablePath ? { executablePath } : {};

export default defineConfig({
  testDir: "tests",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.PW_BASE_URL || "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    serviceWorkers: "allow",
  },
  projects: [
    // Pure unit tests (no browser, no server): scoring and readiness logic in src/lib/intel.
    { name: "unit", testDir: "tests/unit", testMatch: "**/*.spec.ts", fullyParallel: true },
    {
      name: "mobile-chromium",
      testIgnore: /unit\//,
      use: {
        ...devices["Pixel 7"],
        browserName: "chromium",
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
        launchOptions,
      },
    },
    {
      name: "desktop",
      testIgnore: /unit\//,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        launchOptions,
      },
    },
  ],
});
